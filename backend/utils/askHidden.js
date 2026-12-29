const readline = require('readline');

/** შეყვანილი სიმბოლოები ეკრანზე და ბრძანებების ისტორიაში არ რჩება */
const askHidden = (question) =>
  new Promise((resolve) => {
    process.stdout.write(question);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = () => {};
    rl.question('', (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });

module.exports = { askHidden };
