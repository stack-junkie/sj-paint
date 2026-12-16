const test = require('node:test');
const assert = require('node:assert/strict');
const { suggestedName } = require('./suggested-name.cjs');

test('the suggested name carries the target extension once', () => {
  assert.equal(suggestedName('Sunset.json', 'json'), 'Sunset.json');
  assert.equal(suggestedName('Sunset', 'json'), 'Sunset.json');
  assert.equal(suggestedName('Sunset.svg', 'svg'), 'Sunset.svg');
  assert.equal(suggestedName('Sunset.png', 'jpg'), 'Sunset.jpg');
  assert.equal(suggestedName('v1.5', 'json'), 'v1.5.json');
});

test('the suggested name is a safe file name', () => {
  assert.equal(suggestedName('a/b\\c:d?.png', 'png'), 'c_d_.png');
  assert.equal(suggestedName('  ', 'png'), 'Untitled.png');
  assert.equal(suggestedName('CON', 'png'), '_CON.png');
  assert.throws(() => suggestedName(5, 'png'), /Invalid filename/);
});
