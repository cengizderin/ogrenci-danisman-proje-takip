// FR-01 Giriş, FR-02 öğrenci kaydı, oturum bilgisi. NFR-01: hash, şifre kuralı, hesap kilitleme.
const express = require('express');
const { badRequest, conflict, HttpError } = require('../errors');
const { text, normalizeEmail, isCorporateEmail, passwordProblem } = require('../validation');
const {
  hashPassword,
  verifyPassword,
  signToken,
  publicUser,
  MAX_FAILED_LOGINS,
  LOCK_MINUTES,
} = require('../auth');
const { handle } = require('./handle');

const WRONG_CREDENTIALS = 'E-posta veya şifre hatalı';
const LOCKED = `Art arda ${MAX_FAILED_LOGINS} hatalı giriş nedeniyle hesabınız ${LOCK_MINUTES} dakika kilitlendi. Lütfen daha sonra tekrar deneyin.`;

// Kullanıcının grup bilgisi (öğrenci için): panelin hangi ekranı göstereceğini belirler
async function sessionInfo(prisma, user) {
  if (user.role !== 'STUDENT') return { user: publicUser(user), groupId: null, isLeader: false };
  const membership = await prisma.groupMember.findUnique({
    where: { studentId: user.id },
    include: { group: { select: { leaderId: true } } },
  });
  return {
    user: publicUser(user),
    groupId: membership?.groupId ?? null,
    isLeader: membership ? membership.group.leaderId === user.id : false,
  };
}

function authRoutes({ prisma, jwtSecret, requireAuth }) {
  const router = express.Router();

  // FR-02 / BR-18: öğrenciler kurumsal e-postayla kendileri kayıt olur (danışman hesapları ön tanımlı)
  router.post('/register', handle(async (req, res) => {
    const fullName = text(req.body.fullName, { field: 'Ad soyad', required: true, max: 150 });
    const email = normalizeEmail(req.body.email);
    if (!isCorporateEmail(email)) throw badRequest('Yalnızca kurumsal e-posta adresiyle (maltepe.edu.tr) kayıt olunabilir');
    const problem = passwordProblem(req.body.password);
    if (problem) throw badRequest(`${problem}. Şifre en az 8 karakter olmalı, harf ve rakam içermelidir.`);

    const existing = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
    if (existing) throw conflict('Bu e-posta adresiyle kayıtlı bir hesap zaten var');

    const user = await prisma.user.create({
      data: { email, fullName, role: 'STUDENT', passwordHash: await hashPassword(req.body.password) },
    });
    res.status(201).json({ token: signToken(user, jwtSecret), ...(await sessionInfo(prisma, user)) });
  }));

  // FR-01: giriş; hatalı alan belirtilmez. NFR-01: 5 hatalı denemede 15 dk kilit.
  router.post('/login', handle(async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!password) throw badRequest('Şifre zorunludur');

    const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
    if (!user) throw new HttpError(401, WRONG_CREDENTIALS);

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) throw new HttpError(423, LOCKED);

    if (!(await verifyPassword(password, user.passwordHash))) {
      const failed = user.failedLoginCount + 1;
      const lock = failed >= MAX_FAILED_LOGINS;
      await prisma.user.update({
        where: { id: user.id },
        data: lock
          ? { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60 * 1000) }
          : { failedLoginCount: failed },
      });
      throw new HttpError(lock ? 423 : 401, lock ? LOCKED : WRONG_CREDENTIALS);
    }

    if (user.failedLoginCount !== 0 || user.lockedUntil) {
      await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
    }
    res.json({ token: signToken(user, jwtSecret), ...(await sessionInfo(prisma, user)) });
  }));

  router.get('/me', requireAuth, handle(async (req, res) => {
    res.json(await sessionInfo(prisma, req.user));
  }));

  return router;
}

module.exports = { authRoutes };
