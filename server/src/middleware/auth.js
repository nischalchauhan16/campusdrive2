import jwt from 'jsonwebtoken';

/**
 * Stateless JWT authentication middleware.
 * Nothing is stored in server memory — restarts/redeploys keep sessions intact.
 */
export function createAuthMiddleware({ db, env }) {
  function signToken(user) {
    return jwt.sign(
      {
        sub: user.id,
        tenantId: user.tenantId,
        role: user.role,
        email: user.email,
        name: user.name,
      },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn }
    );
  }

  async function requireAuth(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

      if (!token) {
        return res.status(401).json({
          error: 'UNAUTHORIZED',
          message: 'Authentication required. Please sign in.',
        });
      }

      const payload = jwt.verify(token, env.jwtSecret);
      const user = await db.getUserById(payload.sub, payload.tenantId);

      if (!user) {
        return res.status(401).json({
          error: 'UNAUTHORIZED',
          message: 'Session is no longer valid. Please sign in again.',
        });
      }

      req.user = {
        id: user.id,
        tenantId: user.tenantId,
        role: user.role,
        email: user.email,
        name: user.name,
      };
      return next();
    } catch (err) {
      return res.status(401).json({
        error: 'INVALID_TOKEN',
        message: 'Invalid or expired authentication token.',
      });
    }
  }

  function requireRole(role) {
    return (req, res, next) => {
      if (!req.user || req.user.role !== role) {
        return res.status(403).json({
          error: 'FORBIDDEN',
          message: `Only tenant "${role}" accounts can perform this action.`,
        });
      }
      return next();
    };
  }

  return { signToken, requireAuth, requireRole };
}
