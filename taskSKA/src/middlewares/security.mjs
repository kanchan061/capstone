import helmet from 'helmet';

export function securityMiddleware() {
  return helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' }
  });
}
