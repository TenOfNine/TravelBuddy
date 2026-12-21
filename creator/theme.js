// Farbschema aus TravelBuddy übernehmen (gleicher Ursprung, gleiche Einstellung), vor dem ersten Zeichnen.
try {
  const t = JSON.parse(localStorage.getItem('tb.theme'));
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) { /* egal */ }
