/* Rutinas predefinidas. Fuente: "Rutina diciembre-enero.md" y "Rutina 2027.md".
 * Tipos: weight = kg × reps · reps = reps (con lastre opcional) · hold = segundos · check = hecho/no hecho.
 * La clave de cada ejercicio es su nombre normalizado: si el mismo nombre aparece en las dos etapas,
 * el historial continúa (sobrecarga progresiva). La comparación "anterior" prioriza el mismo día de la semana. */
(function () {
  const W = 'weight', R = 'reps', H = 'hold', C = 'check';
  const ex = (name, sets, target, type = W, o = {}) => Object.assign({ name, sets, target, type }, o);
  const block = (title, items) => ({ title, items });

  const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // ---------- Compartidos entre etapas ----------
  const lunesA = {
    name: 'Hipertrofia A', focus: 'Inferior → superior', blocks: [
      block('Inferior', [
        ex('Sentadilla en Smith', 3, '6-10'),
        ex('Peso muerto rumano', 3, '8-10'),
        ex('Aductores', 2, '12-15'),
        ex('Elevaciones de talón', 2, '10-15'),
      ]),
      block('Superior', [
        ex('Press de banca', 3, '6-10'),
        ex('Press inclinado con mancuernas', 2, '8-12'),
        ex('Remo con barra', 3, '8-10'),
        ex('Elevaciones laterales', 2, '12-15'),
        ex('Extensión tras nuca', 2, '10-12'),
        ex('Curl invertido con barra', 2, '10-15'),
      ]),
    ],
  };

  const superiorC = block('Superior', [
    ex('Press inclinado con mancuernas', 3, '8-12'),
    ex('Press de banca', 2, '8-12'),
    ex('Jalón al pecho', 3, '8-12'),
    ex('Remo en polea', 2, '10-12'),
    ex('Elevaciones laterales', 2, '12-15'),
    ex('Extensión de tríceps en polea', 2, '10-15'),
    ex('Curl martillo', 2, '10-12'),
  ]);

  // ---------- Etapa 1: diciembre – enero (6 días) ----------
  const etapa1 = {
    id: 'e1', short: 'Etapa 1', name: 'Diciembre – Enero',
    start: '2026-12-21', end: '2027-02-06', perWeek: 6,
    days: {
      1: lunesA,
      2: {
        name: 'Calistenia de empuje', focus: 'Skills + abdominales', blocks: [
          block('Calentamiento', [ex('Muñecas + práctica de pino', 1, '10 min', C)]),
          block('Skills', [
            ex('Planche', 6, '5-8 s', H, { prog: 'Advanced tuck' }),
            ex('HSPU libre', 4, 'máx − 1-2', R),
          ]),
          block('Fuerza', [ex('Fondos en paralelas', 3, '6-10', R, { lastre: true })]),
          block('Abdominales', [ex('Rutina de abs del video', 1, '1 vuelta', C)]),
        ],
      },
      3: {
        name: 'Hipertrofia B', focus: 'Superior → inferior', blocks: [
          block('Superior', [
            ex('Press militar', 3, '6-10'),
            ex('Jalón al pecho', 3, '8-12'),
            ex('Remo en polea baja', 2, '10-12'),
            ex('Elevaciones laterales', 2, '12-15'),
            ex('Extensión tras nuca', 2, '10-12'),
            ex('Curl con mancuerna', 2, '8-12'),
            ex('Curl de muñeca', 2, '12-20'),
          ]),
          block('Inferior', [
            ex('Prensa', 3, '10-12'),
            ex('Curl femoral', 2, '10-12'),
            ex('Extensión de cuádriceps', 2, '12-15'),
          ]),
        ],
      },
      4: {
        name: 'Calistenia de tirón', focus: 'Skills + abdominales', blocks: [
          block('Calentamiento', [ex('Práctica de pino', 1, '5-10 min', C)]),
          block('Skills', [
            ex('Front lever', 6, '3 s', H, { prog: 'Full', hint: 'O tu máximo − 1 s' }),
            ex('Front lever: negativas', 3, '3', R),
          ]),
          block('Fuerza', [
            ex('Remo en front lever (tuck)', 3, '5-8', R),
            ex('Colgado en barra', 3, 'máx', H),
          ]),
          block('Abdominales', [ex('Rutina de abs del video', 1, '1 vuelta', C)]),
        ],
      },
      5: {
        name: 'Hipertrofia C', focus: 'Inferior → superior', blocks: [
          block('Inferior', [
            ex('Sentadilla en Smith', 3, '8-12'),
            ex('Aductores', 2, '12-15'),
            ex('Extensión de cuádriceps', 2, '12-15'),
            ex('Elevaciones de talón', 2, '12-15'),
          ]),
          superiorC,
        ],
      },
      6: {
        name: 'Calistenia mixta', focus: 'Skills', blocks: [
          block('Calentamiento', [ex('Práctica de pino', 1, '10 min', C)]),
          block('Skills', [
            ex('Planche lean push-ups', 4, '6-8', R),
            ex('Front lever', 4, '3 s', H, { prog: 'Full' }),
          ]),
          block('Salud del hombro', [ex('Face pull', 3, '15')]),
        ],
      },
    },
  };

  // ---------- Etapa 2: Rutina 2027 (4 días) ----------
  const etapa2 = {
    id: 'e2', short: 'Etapa 2', name: 'Rutina 2027',
    start: '2027-02-08', end: null, perWeek: 4,
    days: {
      1: lunesA,
      3: {
        name: 'Skills + Hipertrofia B', focus: 'Aire libre · superior → inferior', blocks: [
          block('Skills', [
            ex('Calentamiento de muñecas + pino', 1, '5-8 min', C),
            ex('Planche', 4, '5-8 s', H, { prog: 'Advanced tuck' }),
            ex('Front lever', 4, '3 s', H, { prog: 'Full' }),
            ex('HSPU libre', 3, 'máx − 1-2', R),
          ]),
          block('Superior', [
            ex('Press militar', 3, '6-10'),
            ex('Dominadas', 3, '6-10', R, { lastre: true }),
            ex('Remo en polea baja', 2, '10-12'),
            ex('Elevaciones laterales', 2, '12-15'),
            ex('Extensión de tríceps en barra', 2, '8-12', R, { hint: 'Anotá la altura de la barra en la nota' }),
            ex('Curl con mancuerna', 2, '8-12', W, { ss: true }),
            ex('Curl de muñeca', 2, '12-20', W, { ss: true }),
          ]),
          block('Inferior', [ex('Prensa', 3, '10-12')]),
        ],
      },
      5: {
        name: 'Hipertrofia C', focus: 'Inferior → superior', blocks: [
          block('Inferior', [
            ex('Sentadilla en Smith', 3, '8-12'),
            ex('Peso muerto rumano', 2, '8-10'),
            ex('Aductores', 2, '12-15'),
            ex('Extensión de cuádriceps', 2, '12-15'),
            ex('Elevaciones de talón', 2, '12-15'),
          ]),
          superiorC,
        ],
      },
      6: {
        name: 'Calistenia con el grupo', focus: 'Lo que proponga el grupo', blocks: [
          block('Grupo', [ex('Entrenamiento con el grupo', 1, 'sesión', C)]),
          block('Si hay lugar', [
            ex('Planche', 4, '5-8 s', H, { prog: 'Advanced tuck', opt: true }),
            ex('Front lever', 4, '3 s', H, { prog: 'Full', opt: true }),
          ]),
        ],
      },
    },
  };

  window.GYM = { PLANS: [etapa1, etapa2], slug };
})();
