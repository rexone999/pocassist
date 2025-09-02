const { exec } = require('child_process');
const url = 'http://localhost:3000/main';

if (process.platform === 'win32') {
  exec(`start ${url}`);
} else if (process.platform === 'darwin') {
  exec(`open ${url}`);
} else {
  exec(`xdg-open ${url}`);
} 