// En web, supabase-js usa localStorage por defecto. Las cabeceras de seguridad (CSP) de
// vercel.json limitan desde dónde puede cargarse código, que es lo que protege ese almacenamiento.
export const secureSessionStorage = undefined;
