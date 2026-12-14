// async route işleyicilerindeki hataları Express hata yöneticisine iletir
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { handle };
