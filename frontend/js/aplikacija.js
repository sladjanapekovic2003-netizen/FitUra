// Logika uporabniškega vmesnika: prijava, termini, rezervacije in profil

const el = id => document.getElementById(id);

function zascitiHtml(vrednost) {
    return String(vrednost ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function oblikujDatum(vrednost) {
    const datum = new Date(vrednost);
    return isNaN(datum) ? vrednost : datum.toLocaleString('sl-SI');
}

function idUporabnika() {
    const podatki = preberiPodatkeZetona();
    return podatki ? Number(podatki.sub) : null;
}

// --- Preklapljanje zaslonov ---

function prikaziZaslon() {
    const podatki = preberiPodatkeZetona();
    const prijavljen = podatki && podatki.exp * 1000 > Date.now();

    el('zaslon-prijava').classList.toggle('skrito', prijavljen);
    el('zaslon-aplikacija').classList.toggle('skrito', !prijavljen);
    el('glava-uporabnik').classList.toggle('skrito', !prijavljen);

    if (prijavljen) {
        el('pozdrav').textContent = `Pozdravljeni, ${podatki.name}`;
        nastaviCasovnikPoteka();
        odpriZavihek('termini');
    } else {
        izbrisiZeton();
    }
}

function odpriZavihek(ime) {
    document.querySelectorAll('nav button').forEach(gumb => {
        gumb.classList.toggle('aktiven', gumb.dataset.zavihek === ime);
    });
    document.querySelectorAll('.zavihek').forEach(zavihek => {
        zavihek.classList.toggle('skrito', zavihek.id !== `zavihek-${ime}`);
    });
    if (ime === 'termini') naloziTermine();
    if (ime === 'rezervacije') naloziRezervacije();
    if (ime === 'profil') naloziProfil();
}

// --- Prijava, registracija, odjava ---

el('obrazec-prijava').addEventListener('submit', async dogodek => {
    dogodek.preventDefault();
    const podatki = Object.fromEntries(new FormData(dogodek.target));
    try {
        const odgovor = await klicApi('/prijava', { metoda: 'POST', telo: podatki });
        shraniZeton(odgovor.zeton);
        prikaziToast('Prijava uspešna.', 'uspeh');
        dogodek.target.reset();
        prikaziZaslon();
    } catch { /* napaka je že prikazana kot toast */ }
});

el('obrazec-registracija').addEventListener('submit', async dogodek => {
    dogodek.preventDefault();
    const podatki = Object.fromEntries(new FormData(dogodek.target));
    try {
        await klicApi('/registracija', { metoda: 'POST', telo: podatki });
        prikaziToast('Registracija uspešna. Zdaj se lahko prijavite.', 'uspeh');
        dogodek.target.reset();
    } catch { }
});

el('gumb-odjava').addEventListener('click', () => {
    izbrisiZeton();
    prikaziToast('Odjava uspešna.', 'uspeh');
    prikaziZaslon();
});

// Samo za demonstracijo: pokvari podpis žetona, da storitve vrnejo ZETON_NEVELJAVEN
el('gumb-pokvari').addEventListener('click', () => {
    const zeton = preberiZeton();
    if (!zeton) return;
    localStorage.setItem(KLJUC_ZETON, zeton.slice(0, -4) + 'abcd');
    prikaziToast('Žeton je pokvarjen. Naslednja zahteva bo zavrnjena.', 'opozorilo');
});

window.addEventListener('fitura-odjava', prikaziZaslon);

document.querySelectorAll('nav button').forEach(gumb => {
    gumb.addEventListener('click', () => odpriZavihek(gumb.dataset.zavihek));
});

// --- Termini ---

async function naloziTermine() {
    try {
        const termini = await klicApi('/termini');
        el('tabela-termini').innerHTML = termini.map(t => `
            <tr>
                <td>${zascitiHtml(t.naziv)}</td>
                <td>${zascitiHtml(t.tip)}</td>
                <td>${zascitiHtml(t.trener)}</td>
                <td>${zascitiHtml(oblikujDatum(t.datum_cas))}</td>
                <td>${zascitiHtml(t.kapaciteta)}</td>
                <td>${t.aktiven
                    ? `<button data-rezerviraj="${t.id}">Rezerviraj</button>`
                    : 'Odpovedan'}</td>
            </tr>`).join('') || '<tr><td colspan="6">Ni terminov.</td></tr>';
    } catch { }
}

el('tabela-termini').addEventListener('click', async dogodek => {
    const terminId = dogodek.target.dataset.rezerviraj;
    if (!terminId) return;
    try {
        await klicApi('/rezervacije', {
            metoda: 'POST',
            telo: { uporabnik_id: idUporabnika(), termin_id: Number(terminId) }
        });
        prikaziToast('Rezervacija ustvarjena.', 'uspeh');
    } catch { }
});

el('obrazec-termin').addEventListener('submit', async dogodek => {
    dogodek.preventDefault();
    const podatki = Object.fromEntries(new FormData(dogodek.target));
    podatki.kapaciteta = Number(podatki.kapaciteta);
    try {
        await klicApi('/termini', { metoda: 'POST', telo: podatki });
        prikaziToast('Termin dodan.', 'uspeh');
        dogodek.target.reset();
        naloziTermine();
    } catch { }
});

// --- Rezervacije ---

async function naloziRezervacije() {
    try {
        const [rezervacije, termini] = await Promise.all([
            klicApi(`/rezervacije/uporabnik/${idUporabnika()}`),
            klicApi('/termini')
        ]);
        const nazivi = Object.fromEntries(termini.map(t => [t.id, `${t.naziv} (${oblikujDatum(t.datum_cas)})`]));
        el('tabela-rezervacije').innerHTML = rezervacije.map(r => `
            <tr>
                <td>${zascitiHtml(r.id)}</td>
                <td>${zascitiHtml(nazivi[r.termin_id] || `Termin ${r.termin_id}`)}</td>
                <td>${zascitiHtml(oblikujDatum(r.datum_rezervacije))}</td>
                <td>${zascitiHtml(r.status)}</td>
                <td>
                    ${r.status !== 'odpovedana' ? `<button class="sekundarni" data-odpovej="${r.id}">Odpovej</button>` : ''}
                    <button class="nevarno" data-izbrisi="${r.id}">Izbriši</button>
                </td>
            </tr>`).join('') || '<tr><td colspan="5">Nimate rezervacij.</td></tr>';
    } catch { }
}

el('tabela-rezervacije').addEventListener('click', async dogodek => {
    const { odpovej, izbrisi } = dogodek.target.dataset;
    try {
        if (odpovej) {
            await klicApi(`/rezervacije/${odpovej}/status`, { metoda: 'PUT', telo: { status: 'odpovedana' } });
            prikaziToast('Rezervacija odpovedana.', 'uspeh');
        } else if (izbrisi) {
            await klicApi(`/rezervacije/${izbrisi}`, { metoda: 'DELETE' });
            prikaziToast('Rezervacija izbrisana.', 'uspeh');
        } else {
            return;
        }
        naloziRezervacije();
    } catch { }
});

// --- Profil ---

async function naloziProfil() {
    try {
        const uporabnik = await klicApi(`/uporabniki/${idUporabnika()}`);
        const obrazec = el('obrazec-profil');
        obrazec.ime.value = uporabnik.ime;
        obrazec.email.value = uporabnik.email;
        const podatki = preberiPodatkeZetona();
        el('podatki-zeton').textContent =
            `Žeton izdan: ${new Date(podatki.iat * 1000).toLocaleString('sl-SI')}, ` +
            `poteče: ${new Date(podatki.exp * 1000).toLocaleString('sl-SI')}`;
    } catch { }
}

el('obrazec-profil').addEventListener('submit', async dogodek => {
    dogodek.preventDefault();
    const podatki = Object.fromEntries(new FormData(dogodek.target));
    try {
        await klicApi(`/uporabniki/${idUporabnika()}`, { metoda: 'PUT', telo: podatki });
        prikaziToast('Profil posodobljen.', 'uspeh');
    } catch { }
});

prikaziZaslon();
