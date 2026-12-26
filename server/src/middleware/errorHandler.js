export function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `Route ${req.method} ${req.originalUrl} not found.`,
  });
}

export function errorHandler(err, req, res, _next) {
  console.error('[API Error]', err);
  if (res.headersSent) return;

  const status = Number(err.status || err.statusCode) || 500;
  res.status(status).json({
    error: err.code || (status === 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR'),
    message: status === 500 ? 'An unexpected server error occurred.' : err.message,
  });
}
