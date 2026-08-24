const http = require('http');

const options = {
  hostname: 'localhost',
  port: 7000,
  path: '/sections/6a4635e5e6b1a086131c0c58/lessons',
  method: 'GET',
};

const req = http.request(options, res => {
  console.log(`statusCode: ${res.statusCode}`);

  res.on('data', d => {
    process.stdout.write(d);
  });
});

req.on('error', error => {
  console.error(error);
});

req.end();
