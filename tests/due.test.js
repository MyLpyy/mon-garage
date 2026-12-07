'use strict';

const { computeDue, ajouterMois, resumer, aujourdhui } = require('../src/main/due');

const VIDE = { intervalle_km: null, intervalle_mois: null, derniere_date: null, dernier_km: null };
const calcul = (plan, kmActuel, jour, seuils) =>
    computeDue({ plan: { ...VIDE, ...plan }, kmActuel, aujourdhui: jour, seuils });

describe('un seul intervalle', () => {
    const planKm = { intervalle_km: 6000, dernier_km: 10000 };

    test('km seul : OK', () => {
        const r = calcul(planKm, 12000, '2026-03-10');
        expect(r.reste_km).toBe(4000);
        expect(r.statut).toBe('ok');
        expect(r.critere).toBe('km');
        expect(r.reste_jours).toBeNull();
    });

    test('km seul : Bientôt au seuil (inclusif)', () => {
        expect(calcul(planKm, 15000, '2026-03-10').statut).toBe('bientot');
    });

    test('km seul : En retard à 0 et au-delà', () => {
        expect(calcul(planKm, 16000, '2026-03-10').statut).toBe('retard');
        const r = calcul(planKm, 17000, '2026-03-10');
        expect(r.reste_km).toBe(-1000);
        expect(r.statut).toBe('retard');
    });

    const planTemps = { intervalle_mois: 6, derniere_date: '2026-01-10' };

    test('temps seul : OK, Bientôt, En retard', () => {
        const ok = calcul(planTemps, 0, '2026-03-10');
        expect(ok.echeance_date).toBe('2026-07-10');
        expect(ok.reste_jours).toBe(122);
        expect(ok.statut).toBe('ok');
        expect(ok.reste_km).toBeNull();
        expect(calcul(planTemps, 0, '2026-06-20')).toMatchObject({ reste_jours: 20, statut: 'bientot' });
        expect(calcul(planTemps, 0, '2026-07-10')).toMatchObject({ reste_jours: 0, statut: 'retard' });
    });

    test('seuils personnalisés', () => {
        expect(calcul(planKm, 12000, '2026-03-10', { km: 5000, jours: 30 }).statut).toBe('bientot');
    });
});

describe('fin de mois', () => {
    test('ajout de mois avec recalage sur le dernier jour', () => {
        expect(ajouterMois('2026-01-31', 1)).toBe('2026-02-28');
        expect(ajouterMois('2028-01-31', 1)).toBe('2028-02-29');
        expect(ajouterMois('2024-02-29', 12)).toBe('2025-02-28');
        expect(ajouterMois('2026-08-31', 6)).toBe('2027-02-28');
        expect(ajouterMois('2026-12-15', 2)).toBe('2027-02-15');
    });

    test('échéance calculée un 31 janvier', () => {
        const r = calcul({ intervalle_mois: 1, derniere_date: '2026-01-31' }, 0, '2026-02-27');
        expect(r.echeance_date).toBe('2026-02-28');
        expect(r.reste_jours).toBe(1);
        expect(r.statut).toBe('bientot');
    });
});

describe('premier arrivé : km OU temps', () => {
    const vidange = {
        intervalle_km: 6000,
        intervalle_mois: 6,
        dernier_km: 10000,
        derniere_date: '2026-01-10'
    };

    test('le temps dépasse avant les km', () => {
        const r = calcul(vidange, 10500, '2026-07-20');
        expect(r.statut).toBe('retard');
        expect(r.critere).toBe('temps');
    });

    test('les km dépassent avant le temps', () => {
        const r = calcul(vidange, 16500, '2026-02-01');
        expect(r.statut).toBe('retard');
        expect(r.critere).toBe('km');
    });

    test('tout est OK : le critère le plus proche est retenu', () => {
        const r = calcul(vidange, 10500, '2026-02-10');
        expect(r.statut).toBe('ok');
        expect(r.critere).toBe('temps');
        expect(r.reste_km).toBe(5500);
        expect(r.reste_jours).toBe(150);
    });

    test('la gravité prime sur la part restante', () => {
        const plan = { intervalle_km: 15000, dernier_km: 0, intervalle_mois: 3, derniere_date: '2026-01-10' };
        const r = calcul(plan, 13900, '2026-03-16');
        expect(r.statut).toBe('bientot');
        expect(r.critere).toBe('temps');
    });
});

describe('données manquantes', () => {
    test('aucune donnée de dernier entretien : statut inconnu', () => {
        const r = calcul({ intervalle_km: 6000, intervalle_mois: 12 }, 5000, '2026-03-10');
        expect(r.statut).toBe('inconnu');
        expect(r.critere).toBeNull();
    });

    test('un seul critère calculable', () => {
        const r = calcul({ intervalle_km: 6000, intervalle_mois: 12, dernier_km: 10000 }, 12000, '2026-03-10');
        expect(r.statut).toBe('ok');
        expect(r.critere).toBe('km');
        expect(r.reste_jours).toBeNull();
    });
});

describe('validation', () => {
    test('km négatif refusé', () => {
        expect(() => calcul({ intervalle_km: 6000, dernier_km: 0 }, -1, '2026-03-10')).toThrow();
        expect(() => calcul({ intervalle_km: 6000, dernier_km: -5 }, 100, '2026-03-10')).toThrow();
    });

    test('intervalles invalides refusés', () => {
        expect(() => calcul({ intervalle_km: 0, dernier_km: 0 }, 100, '2026-03-10')).toThrow();
        expect(() => calcul({ intervalle_km: -6000, dernier_km: 0 }, 100, '2026-03-10')).toThrow();
        expect(() => calcul({}, 100, '2026-03-10')).toThrow();
    });

    test('dates et seuils invalides refusés', () => {
        expect(() => calcul({ intervalle_mois: 6, derniere_date: '2026-02-31' }, 0, '2026-03-10')).toThrow();
        expect(() => calcul({ intervalle_mois: 6, derniere_date: '2026-01-10' }, 0, '10/03/2026')).toThrow();
        expect(() => calcul({ intervalle_km: 6000, dernier_km: 0 }, 0, '2026-03-10', { km: -1, jours: 30 })).toThrow();
    });
});

describe('résumé et date du jour', () => {
    test('statut le plus grave et prochaine tâche', () => {
        const elements = [
            { tache: 'Pneus', echeance: calcul({ intervalle_km: 15000, dernier_km: 0 }, 1000, '2026-03-10') },
            { tache: 'Vidange', echeance: calcul({ intervalle_km: 6000, dernier_km: 0 }, 7000, '2026-03-10') },
            { tache: 'Bougies', echeance: calcul({ intervalle_km: 12000 }, 7000, '2026-03-10') }
        ];
        const r = resumer(elements);
        expect(r.statut).toBe('retard');
        expect(r.prochain.tache).toBe('Vidange');
        expect(r.en_retard).toBe(1);
        expect(r.bientot).toBe(0);
    });

    test('liste vide ou entièrement inconnue', () => {
        expect(resumer([]).statut).toBe('inconnu');
        const inconnu = [{ tache: 'X', echeance: calcul({ intervalle_km: 6000 }, 0, '2026-03-10') }];
        expect(resumer(inconnu)).toMatchObject({ statut: 'inconnu', prochain: null });
    });

    test('aujourdhui renvoie une date ISO locale', () => {
        expect(aujourdhui(new Date(2026, 11, 5))).toBe('2026-12-05');
    });
});