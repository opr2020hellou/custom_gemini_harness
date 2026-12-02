import {createInterface} from 'node:readline';

const rl = createInterface({input:process.stdin,output:process.stdout})

rl.on('line', (line) => {process.stdout.write(`echo ${line}\n`)})