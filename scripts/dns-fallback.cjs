/**
 * dns-fallback.cjs — Shim CommonJS para interceptar dns.lookup
 *
 * Cuando getaddrinfo del sistema falla (ENOTFOUND/EAI_AGAIN/ESERVFAIL),
 * reintenta con servidores DNS públicos (1.1.1.1, 8.8.8.8).
 * Cachea aciertos del fallback 5 minutos.
 *
 * Uso: node --require ./scripts/dns-fallback.cjs <programa>
 */

const dns = require('dns');

// Cache para fallback: { "host:family": { address, family, time } }
const fallbackCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos

// Hosts que ya han sido registrados en logs (evitar spam)
const hostsLogged = new Set();

// Guardamos el lookup original
const originalLookup = dns.lookup;

/**
 * Wrapper de dns.lookup que soporta fallback a DNS públicos
 */
dns.lookup = function (hostname, options, callback) {
  // Normalizar argumentos: options es opcional
  let opts = options || {};
  let cb = callback;

  if (typeof options === 'function') {
    cb = options;
    opts = {};
  }

  // Intentar lookup original
  return originalLookup.call(this, hostname, opts, (err, address, family) => {
    // Si tuvo éxito, retornar
    if (!err) {
      return cb(err, address, family);
    }

    // Si es un error de DNS que podemos fallback
    if (err.code && ['ENOTFOUND', 'EAI_AGAIN', 'ESERVFAIL'].includes(err.code)) {
      // Log una sola vez por host
      if (!hostsLogged.has(hostname)) {
        hostsLogged.add(hostname);
        console.error(`[dns-fallback] ${hostname}: ${err.code}, usando fallback (1.1.1.1, 8.8.8.8)`);
      }

      // Verificar cache del fallback
      const cacheKey = `${hostname}:${opts.family || 0}`;
      const cached = fallbackCache.get(cacheKey);
      if (cached && Date.now() - cached.time < CACHE_TTL_MS) {
        return cb(null, cached.address, cached.family);
      }

      // Usar resolver de DNS público
      const resolver = new dns.Resolver();
      resolver.setServers(['1.1.1.1', '8.8.8.8']);

      // Elegir resolve4 o resolve6 según family
      const resolveFn = opts.family === 6 ? resolver.resolve6 : resolver.resolve4;

      resolveFn.call(resolver, hostname, (resolveErr, addresses) => {
        if (resolveErr) {
          return cb(resolveErr);
        }

        // Usar la primera dirección
        const address = addresses[0];
        const family = opts.family === 6 ? 6 : 4;

        // Cachear el resultado
        fallbackCache.set(cacheKey, {
          address,
          family,
          time: Date.now()
        });

        // Si opts.all es true, retornar array de {address, family}
        if (opts.all) {
          return cb(null, addresses.map(addr => ({ address: addr, family })));
        }

        cb(null, address, family);
      });
    } else {
      // Otros errores, pasar como está
      cb(err);
    }
  });
};

/**
 * Wrapper de dns.promises.lookup (si está disponible)
 */
if (dns.promises && dns.promises.lookup) {
  const originalPromiseLookup = dns.promises.lookup;
  dns.promises.lookup = async function (hostname, options) {
    try {
      return await originalPromiseLookup.call(this, hostname, options);
    } catch (err) {
      if (err.code && ['ENOTFOUND', 'EAI_AGAIN', 'ESERVFAIL'].includes(err.code)) {
        // Log una sola vez por host
        if (!hostsLogged.has(hostname)) {
          hostsLogged.add(hostname);
          console.error(`[dns-fallback] ${hostname}: ${err.code}, usando fallback (1.1.1.1, 8.8.8.8)`);
        }

        // Verificar cache del fallback
        const cacheKey = `${hostname}:${options?.family || 0}`;
        const cached = fallbackCache.get(cacheKey);
        if (cached && Date.now() - cached.time < CACHE_TTL_MS) {
          if (options?.all) {
            return [{ address: cached.address, family: cached.family }];
          }
          return { address: cached.address, family: cached.family };
        }

        // Usar resolver de DNS público
        const resolver = new dns.Resolver();
        resolver.setServers(['1.1.1.1', '8.8.8.8']);

        const resolveFn = options?.family === 6 ? resolver.resolve6 : resolver.resolve4;
        const addresses = await new Promise((resolve, reject) => {
          resolveFn.call(resolver, hostname, (err, addrs) => {
            if (err) reject(err);
            else resolve(addrs);
          });
        });

        const address = addresses[0];
        const family = options?.family === 6 ? 6 : 4;

        // Cachear el resultado
        fallbackCache.set(cacheKey, {
          address,
          family,
          time: Date.now()
        });

        if (options?.all) {
          return addresses.map(addr => ({ address: addr, family }));
        }
        return { address, family };
      }
      throw err;
    }
  };
}
