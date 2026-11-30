// Código ISO → [nombre en español, región]
export const REGIONES = ['América Latina y Caribe', 'Europa', 'África', 'Asia', 'Medio Oriente y Cáucaso', 'Mundo anglo', 'Oceanía'];
const [LAT, EUR, AFR, ASI, MOR, ANG, OCE] = REGIONES;

export const PAISES = {
  AR: ['Argentina', LAT], UY: ['Uruguay', LAT], BR: ['Brasil', LAT], CL: ['Chile', LAT], MX: ['México', LAT],
  CO: ['Colombia', LAT], VE: ['Venezuela', LAT], PE: ['Perú', LAT], BO: ['Bolivia', LAT], GT: ['Guatemala', LAT],
  PA: ['Panamá', LAT], CU: ['Cuba', LAT], PR: ['Puerto Rico', LAT], DO: ['República Dominicana', LAT],
  JM: ['Jamaica', LAT], TT: ['Trinidad y Tobago', LAT], HT: ['Haití', LAT], GP: ['Guadalupe', LAT],
  BB: ['Barbados', LAT], PY: ['Paraguay', LAT], EC: ['Ecuador', LAT], CR: ['Costa Rica', LAT], NI: ['Nicaragua', LAT], HN: ['Honduras', LAT], SV: ['El Salvador', LAT],

  FR: ['Francia', EUR], BE: ['Bélgica', EUR], CH: ['Suiza', EUR], DE: ['Alemania', EUR], AT: ['Austria', EUR],
  IT: ['Italia', EUR], ES: ['España', EUR], PT: ['Portugal', EUR], NL: ['Países Bajos', EUR], SE: ['Suecia', EUR],
  NO: ['Noruega', EUR], IS: ['Islandia', EUR], FI: ['Finlandia', EUR], DK: ['Dinamarca', EUR], EE: ['Estonia', EUR],
  LV: ['Letonia', EUR], LT: ['Lituania', EUR], GR: ['Grecia', EUR], PL: ['Polonia', EUR], CZ: ['Chequia', EUR],
  SK: ['Eslovaquia', EUR], HU: ['Hungría', EUR], RU: ['Rusia', EUR], UA: ['Ucrania', EUR], BY: ['Bielorrusia', EUR],
  RS: ['Serbia', EUR], HR: ['Croacia', EUR], BA: ['Bosnia y Herzegovina', EUR], SI: ['Eslovenia', EUR],
  MD: ['Moldavia', EUR], MK: ['Macedonia del Norte', EUR], AL: ['Albania', EUR], RO: ['Rumania', EUR], BG: ['Bulgaria', EUR],

  NG: ['Nigeria', AFR], GH: ['Ghana', AFR], ML: ['Malí', AFR], SN: ['Senegal', AFR], GN: ['Guinea', AFR],
  CI: ['Costa de Marfil', AFR], BJ: ['Benín', AFR], NE: ['Níger', AFR], MR: ['Mauritania', AFR], GM: ['Gambia', AFR],
  SL: ['Sierra Leona', AFR], CV: ['Cabo Verde', AFR], CM: ['Camerún', AFR], CD: ['RD Congo', AFR], CG: ['Congo', AFR],
  AO: ['Angola', AFR], ET: ['Etiopía', AFR], SO: ['Somalia', AFR], SD: ['Sudán', AFR], KE: ['Kenia', AFR],
  TZ: ['Tanzania', AFR], UG: ['Uganda', AFR], ZM: ['Zambia', AFR], ZW: ['Zimbabue', AFR], MZ: ['Mozambique', AFR],
  MG: ['Madagascar', AFR], ZA: ['Sudáfrica', AFR], DZ: ['Argelia', AFR], MA: ['Marruecos', AFR], TN: ['Túnez', AFR],
  EG: ['Egipto', AFR], LY: ['Libia', AFR], EH: ['Sahara Occidental', AFR], BF: ['Burkina Faso', AFR], TG: ['Togo', AFR],

  JP: ['Japón', ASI], KR: ['Corea del Sur', ASI], CN: ['China', ASI], TW: ['Taiwán', ASI], HK: ['Hong Kong', ASI],
  MN: ['Mongolia', ASI], IN: ['India', ASI], PK: ['Pakistán', ASI], BD: ['Bangladés', ASI], LK: ['Sri Lanka', ASI],
  NP: ['Nepal', ASI], AF: ['Afganistán', ASI], UZ: ['Uzbekistán', ASI], KZ: ['Kazajistán', ASI], ID: ['Indonesia', ASI],
  PH: ['Filipinas', ASI], TH: ['Tailandia', ASI], KH: ['Camboya', ASI], VN: ['Vietnam', ASI], MY: ['Malasia', ASI],
  SG: ['Singapur', ASI], MM: ['Myanmar', ASI],

  TR: ['Turquía', MOR], IR: ['Irán', MOR], LB: ['Líbano', MOR], SY: ['Siria', MOR], IQ: ['Irak', MOR],
  IL: ['Israel', MOR], PS: ['Palestina', MOR], JO: ['Jordania', MOR], SA: ['Arabia Saudita', MOR], YE: ['Yemen', MOR],
  AM: ['Armenia', MOR], GE: ['Georgia', MOR], AZ: ['Azerbaiyán', MOR],

  US: ['Estados Unidos', ANG], GB: ['Reino Unido', ANG], IE: ['Irlanda', ANG], CA: ['Canadá', ANG],

  AU: ['Australia', OCE], NZ: ['Nueva Zelanda', OCE], PG: ['Papúa Nueva Guinea', OCE], FJ: ['Fiyi', OCE],
};
