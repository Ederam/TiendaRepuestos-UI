/**
 * @fileoverview Configuración para despliegue en producción en la nube (Vercel -> Railway).
 * useMocks: false conecta todos los adaptadores HTTP reales contra el API .NET 8 en Railway.
 */
export const environment = {
  production: true,
  apiUrl: 'https://macrolatas-api-pro.up.railway.app/api',
  useMocks: false,
};
