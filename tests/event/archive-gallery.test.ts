import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveGallery } from '../../src/lib/archive-gallery.ts';

test('archive uses the editorial ticket label and skips posters and unavailable images', () => {
  const body = `
import poster from '../../../gallery/poster.jpg';
import photo from '../../../gallery/photo.jpg';
import missing from '../../../gallery/missing.jpg';
import ticket from '../../../gallery/ticket.jpg';
<Gallery images={[
  { src: poster, title: 'Plakat' },
  { src: photo, alt: 'Band auf der Bühne' },
  { src: missing, title: 'Ticket' },
  { src: ticket, title: 'Einlass', alt: 'Ticket für die Ultrabowl' },
]} />`;
  const result = archiveGallery(body, path => !path.endsWith('missing.jpg'));
  assert.deepEqual(result.ticket, { path: '../content/gallery/ticket.jpg', label: 'Ticket für die Ultrabowl' });
  assert.deepEqual(result.photo, { path: '../content/gallery/photo.jpg', alt: 'Band auf der Bühne' });
});
