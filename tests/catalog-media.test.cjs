const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { catalogImageUrl } = require('../frontend/shared/catalog-media');

test('known poster artwork resolves locally and preserves custom cover choices', () => {
    const oldCover = 'https://media.kitsu.app/anime/45515/poster_image/large-359a1bd7e521576d5a92f81dce8d5e5e.jpeg';
    const replacement = catalogImageUrl(oldCover);
    assert.equal(replacement, 'covers/poster-arcane-s2.jpg');
    assert.ok(fs.existsSync(path.join(__dirname, '..', replacement)));
    assert.equal(catalogImageUrl('https://example.com/custom.jpg'), 'https://example.com/custom.jpg');
});
