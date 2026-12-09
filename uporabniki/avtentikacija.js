const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'fitura-lokalna-skrivnost-za-jwt-2026';
const JWT_TRAJANJE = process.env.JWT_TRAJANJE || '1h';

// Poti, ki ne potrebujejo žetona
const JAVNE_POTI = ['/health', '/openapi.json', '/registracija', '/prijava'];

// Ustvari žeton JWT ob prijavi (iat in exp doda knjižnica sama)
function ustvariZeton(uporabnik) {
    return jwt.sign(
        { sub: String(uporabnik.id), name: uporabnik.ime, email: uporabnik.email },
        JWT_SECRET,
        { algorithm: 'HS256', expiresIn: JWT_TRAJANJE }
    );
}

// Middleware, ki preveri žeton v glavi Authorization: Bearer <zeton>
function preveriZeton(req, res, next) {
    if (JAVNE_POTI.includes(req.path) || req.path.startsWith('/dokumentacija')) {
        return next();
    }

    const glava = req.headers.authorization || '';
    const [tip, zeton] = glava.split(' ');

    if (tip !== 'Bearer' || !zeton) {
        return res.status(401).json({ napaka: 'ZETON_MANJKA', sporocilo: 'Manjka žeton JWT.' });
    }

    try {
        req.uporabnik = jwt.verify(zeton, JWT_SECRET, { algorithms: ['HS256'] });
        next();
    } catch (napaka) {
        if (napaka.name === 'TokenExpiredError') {
            return res.status(401).json({ napaka: 'ZETON_POTEKEL', sporocilo: 'Žeton JWT je potekel.' });
        }
        return res.status(401).json({ napaka: 'ZETON_NEVELJAVEN', sporocilo: 'Žeton JWT ni veljaven.' });
    }
}

module.exports = { ustvariZeton, preveriZeton };