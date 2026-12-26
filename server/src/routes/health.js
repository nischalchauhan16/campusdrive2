import { Router } from 'express';

export function createHealthRouter({ env }) {
  const router = Router();

  /**
   * Mandatory evaluation endpoint (exact format from Page 2 of problem statement):
   * { "roll_no": "2300320100147", "problem": 3, "commit": "a1b2c3d" }
   */
  router.get('/health', (_req, res) => {
    res.status(200).json({
      roll_no: env.rollNo,
      problem: env.problemNumber,
      commit: env.commit,
    });
  });

  return router;
}
