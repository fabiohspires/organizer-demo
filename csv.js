'use strict';

function tokenizeCsv(text, delimiter) {
  const rows = [];
  let row = [];
  let value = '';
  let quote = false;
  let closed = false;
  const cell = () => { row.push(value.trim()); value = ''; closed = false; };
  const line = () => {
    cell();
    if (row.some(Boolean)) rows.push(row);
    row = [];
    if (rows.length > 1001) throw Error('Use um CSV com até 1.000 lançamentos.');
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch !== '"') value += ch;
      else if (text[i + 1] === '"') { value += ch; i++; }
      else { quote = false; closed = true; }
    } else if (ch === delimiter) {
      cell();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      line();
    } else if (closed) {
      if (ch !== ' ' && ch !== '\t') throw Error('O arquivo tem aspas fora do padrão CSV.');
    } else if (ch === '"') {
      if (value.trim()) throw Error('O arquivo tem aspas fora do padrão CSV.');
      value = '';
      quote = true;
    } else {
      value += ch;
    }
  }
  if (quote) throw Error('O arquivo tem aspas incompletas.');
  line();
  return rows;
}
