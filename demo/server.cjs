require('node:http').createServer((req, res) => {
  res.writeHead(req.url === '/health' ? 200 : 404)
  res.end('Ready')
}).listen(3000)
