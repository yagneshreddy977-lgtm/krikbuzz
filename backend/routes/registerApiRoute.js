export function registerApiRoute(router, path, methods) {
  const route = router.route(path)
  const allowed = []
  for (const [method, handlers] of Object.entries(methods)) {
    route[method](...handlers)
    allowed.push(method.toUpperCase())
    if (method === 'get' && !methods.head) allowed.push('HEAD')
  }
  const allow = [...allowed, 'OPTIONS'].join(', ')
  route.options((_req, res) => res.set('Allow', allow).type('text/plain').send(allow))
  route.all((_req, res) => res.set('Allow', allow).set('Cache-Control', 'no-store')
    .status(405).json({ error: 'Method not allowed.' }))
}
