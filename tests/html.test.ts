import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from '../src/server/html';

const page = `<ul id="events">
  <li class="event  featured"><a href="/one"><h3>Synthetic Caf&eacute; &amp; Band</h3></a><sub>Hall</sub></li>
  <li class="event"><a href="/two"><h3>Mock Trio</h3></a></li>
</ul><p class="event">Outside</p>`;

test('selections read text, attributes, and classes in document order', () => {
  const $ = load(page);
  assert.equal($('h3').first().text(), 'Synthetic Caf\u00e9 & Band');
  assert.equal($('h3').text(), 'Synthetic Caf\u00e9 & BandMock Trio');
  assert.equal($('a[href="/two"]').attr('href'), '/two');
  assert.equal($('.missing').attr('href'), undefined);
  assert.equal($('.missing').text(), '');
  assert.equal($('li').first().hasClass('featured'), true);
  assert.equal($('p').hasClass('featured'), false);
  assert.deepEqual(
    $('p, a')
      .toArray()
      .map((element) => $(element).attr('href')),
    ['/one', '/two', undefined]
  );
});

test('selections stay scoped to their own elements', () => {
  const $ = load(page);
  assert.equal($('#events').children('.event').length, 2);
  assert.equal($('#events').children('a').length, 0);
  assert.equal($('#events').find('.event').length, 2);
  assert.equal($('h3').first().closest('a').attr('href'), '/one');
  assert.equal($('h3').closest('table').length, 0);
});

test('nested matches are returned once', () => {
  const $ = load('<div><div><b>Synthetic</b></div></div>');
  assert.equal($('div').find('b').length, 1);
});

test('removing from a clone leaves the page unchanged', () => {
  const $ = load(page);
  const copy = $('li').first().clone();
  copy.find('sub').remove();
  assert.equal(copy.text(), 'Synthetic Caf\u00e9 & Band');
  assert.equal($('sub').text(), 'Hall');
});

test('elements serialize with their own tag and escaped content', () => {
  const html = '<p title="a &quot;b&quot;">1 &lt; 2 &amp; 3<br></p>';
  const $ = load(html);
  assert.equal($.html($('p').toArray()[0]), html);
});
