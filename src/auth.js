// Kimlik doğrulama: bcrypt şifre hash'i (NFR-01), JWT oturum belirteci (NFR-02) ve rol kontrolü.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { unauthorized, forbidden } = require('./errors');

const BCRYPT_COST = 10;          // NFR-01: maliyet ≥ 10
const TOKEN_TTL = '60m';         // NFR-02: belirteç 60 dakika geçerli
const MAX_FAILED_LOGINS = 5;     // NFR-01: art arda 5 hatalı giriş
const LOCK_MINUTES = 15;         // NFR-01: 15 dakika kilit

const hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST);
const verifyPassword = (password, hash) => bcrypt.compare(password, hash);

function signToken(user, secret) {
  return jwt.sign({ sub: String(user.id), role: user.role }, secret, { expiresIn: TOKEN_TTL });
}

// İstemciye dönen kullanıcı bilgisi (şifre ve kilit alanları hiçbir zaman dönmez)
function publicUser(user) {
  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role };
}

// Authorization: Bearer <token> → req.user
function authenticate({ prisma, jwtSecret }) {
  return async (req, _res, next) => {
    try {
      const header = req.get('authorization') || '';
      const match = header.match(/^Bearer\s+(.+)$/i);
      if (!match) throw unauthorized('Oturum açmanız gerekiyor');

      let payload;
      try {
        payload = jwt.verify(match[1], jwtSecret);
      } catch (err) {
        if (err.name === 'TokenExpiredError') throw unauthorized('Oturumunuzun süresi doldu, lütfen tekrar giriş yapın');
        throw unauthorized('Oturum bilgisi geçersiz, lütfen tekrar giriş yapın');
      }

      const user = await prisma.user.findUnique({ where: { id: Number(payload.sub) } });
      if (!user) throw unauthorized('Oturum bilgisi geçersiz, lütfen tekrar giriş yapın');
      req.user = publicUser(user);
      next();
    } catch (err) {
      next(err);
    }
  };
}

const ROLE_NAMES = { STUDENT: 'öğrenci', ADVISOR: 'danışman' };

function requireRole(role) {
  return (req, _res, next) => {
    if (req.user?.role !== role) return next(forbidden(`Bu işlemi yalnızca ${ROLE_NAMES[role]} yapabilir`));
    next();
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  publicUser,
  authenticate,
  requireRole,
  MAX_FAILED_LOGINS,
  LOCK_MINUTES,
};
