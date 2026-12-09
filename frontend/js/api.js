// Skupni modul za komunikacijo s storitvami FitUra prek API Gateway-a.
// Hrani žeton JWT, ga doda v glavo vsake zahteve in obravnava napake.

const KLJUC_ZETON = 'fitura_zeton';
let casovnikPoteka = null;

function prikaziToast(besedilo, vrsta = 'napaka') {
    const barve = {
        napaka: '#dc2626',
        uspeh: '#16a34a',
        opozorilo: '#d97706'
    };
    Toastify({
        text: besedilo,
        duration: 4000,
        gravity: 'top',
        position: 'right',
        close: true,
        style: { background: barve[vrsta] || barve.napaka }
    }).showToast();
}

function shraniZeton(zeton) {
    localStorage.setItem(KLJUC_ZETON, zeton);
    nastaviCasovnikPoteka();
}

function preberiZeton() {
    return localStorage.getItem(KLJUC_ZETON);
}

function izbrisiZeton() {
    localStorage.removeItem(KLJUC_ZETON);
    clearTimeout(casovnikPoteka);
}

// Prebere payload žetona (sub, name, iat, exp) brez preverjanja podpisa.
// Podpis preverjajo storitve, odjemalec podatke uporabi samo za prikaz.
function preberiPodatkeZetona() {
    const zeton = preberiZeton();
    if (!zeton) return null;
    try {
        const del = zeton.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const json = decodeURIComponent(
            atob(del).split('').map(z => '%' + ('00' + z.charCodeAt(0).toString(16)).slice(-2)).join('')
        );
        return JSON.parse(json);
    } catch {
        return null;
    }
}

// Ko žeton poteče, uporabnika samodejno odjavimo in ga obvestimo
function nastaviCasovnikPoteka() {
    clearTimeout(casovnikPoteka);
    const podatki = preberiPodatkeZetona();
    if (!podatki || !podatki.exp) return;
    const preostaloMs = podatki.exp * 1000 - Date.now();
    if (preostaloMs <= 0) return;
    casovnikPoteka = setTimeout(() => {
        prikaziToast('Vaš žeton JWT je potekel. Prijavite se znova.', 'opozorilo');
        izbrisiZeton();
        window.dispatchEvent(new Event('fitura-odjava'));
    }, preostaloMs);
}

// Iz odgovora storitve izlušči berljivo sporočilo (storitve imajo različne oblike napak)
function sporociloNapake(podatki, status) {
    if (!podatki) return `Napaka ${status}`;
    if (podatki.sporocilo) return podatki.sporocilo;
    if (typeof podatki.detail === 'string') return podatki.detail;
    if (Array.isArray(podatki.detail)) return 'Neveljavni podatki.';
    if (podatki.error) return podatki.error;
    return `Napaka ${status}`;
}

// Glavna funkcija za klic storitve
async function klicApi(pot, { metoda = 'GET', telo } = {}) {
    const glave = { 'Content-Type': 'application/json' };
    const zeton = preberiZeton();
    if (zeton) {
        glave['Authorization'] = `Bearer ${zeton}`;
    }

    let odgovor;
    try {
        odgovor = await fetch(pot, {
            method: metoda,
            headers: glave,
            body: telo !== undefined ? JSON.stringify(telo) : undefined
        });
    } catch {
        prikaziToast('Storitev ni dosegljiva.');
        throw new Error('Storitev ni dosegljiva.');
    }

    let podatki = null;
    const besedilo = await odgovor.text();
    if (besedilo) {
        try { podatki = JSON.parse(besedilo); } catch { podatki = null; }
    }

    if (odgovor.status === 401 && podatki && podatki.napaka) {
        // Napake žetona JWT: manjkajoč, potekel ali neveljaven
        const sporocila = {
            ZETON_MANJKA: 'Niste prijavljeni. Prijavite se.',
            ZETON_POTEKEL: 'Vaš žeton JWT je potekel. Prijavite se znova.',
            ZETON_NEVELJAVEN: 'Vaš žeton JWT ni veljaven. Prijavite se znova.'
        };
        prikaziToast(sporocila[podatki.napaka] || podatki.sporocilo);
        izbrisiZeton();
        window.dispatchEvent(new Event('fitura-odjava'));
        throw new Error(podatki.napaka);
    }

    if (!odgovor.ok) {
        const sporocilo = sporociloNapake(podatki, odgovor.status);
        prikaziToast(sporocilo);
        throw new Error(sporocilo);
    }

    return podatki;
}
