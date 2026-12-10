import {createInterface} from 'node:readline';
import {styleText} from 'node:util';


const rl = createInterface({input:process.stdin, output:process.stdout,
  prompt: styleText(['bold', 'green'], '>>>')})


rl.on('line', (line) => {process.stdout.write(`echo ${line}\n`)})