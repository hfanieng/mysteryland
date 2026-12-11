// Some invitations and concert photos also carry the gallery tag "Ticket".
// Preserve the report's explicit selection and wording for the artist archive.
export function archiveGallery(body: string, available: (path: string) => boolean) {
  const imports = new Map(Array.from(
    body.matchAll(/^import\s+(\w+)\s+from\s+['"](?:\.\.\/)+gallery\/([^'"]+)['"]/gm),
    ([, name, file]) => [name, `../content/gallery/${file}`],
  ));
  let photo: { path: string; alt?: string } | undefined;
  for (const [gallery] of body.matchAll(/<Gallery\b[\s\S]*?\/>/g)) {
    for (const [, name, attributes] of gallery.matchAll(/\{\s*src:\s*(\w+)\b([^{}]*)\}/g)) {
      const path = imports.get(name);
      if (!path || !available(path)) continue;
      const title = attributes.match(/\btitle:\s*(['"])(.*?)\1/i)?.[2];
      const alt = attributes.match(/\balt:\s*(['"])(.*?)\1/i)?.[2];
      const labels = [title ?? '', alt ?? ''];
      const ticket = labels.find(label => /^Ticket/i.test(label));
      if (ticket) return { ticket: { path, label: ticket }, photo };
      if (!photo && !labels.some(label => /Flyer|Plakat|VIP-Karte|Standbild/i.test(label))) {
        photo = { path, alt };
      }
    }
  }
  return { ticket: undefined, photo };
}
