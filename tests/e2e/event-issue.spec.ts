import { expect, test } from '@playwright/test';
import sharp from 'sharp';

test('Bildablage übernimmt eingebettete Eventdaten in einen korrigierbaren Issue-Entwurf', async ({ page }) => {
  const jpg = await sharp({create:{width:8,height:8,channels:3,background:'white'}})
    .withExif({IFD0:{ImageDescription:'Die Band@Berlin/Club'},IFD2:{DateTimeOriginal:'2026:11:12 12:00:00'}}).jpeg().toBuffer();
  await page.route('**/__issue/catalog', route => route.fulfill({ json: {
    categories:['Konzert','TBA'], artists:['Die Band'], cities:['Berlin'], venues:['Club'], organizers:[],
  }}));
  let sent;
  await page.route('**/__issue/create', route => {
    sent = route.request().postDataJSON();
    return route.fulfill({ json:{url:'https://github.com/hfanieng/mysteryland/issues/123'} });
  });
  await page.goto('/__issue/');
  await expect(page.locator('.searchable-select__trigger')).toHaveCount(5);
  await page.evaluate(bytes => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)],'Ticket.jpg',{type:'image/jpeg'}));
    document.querySelector('#drop')!.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:transfer}));
  }, Array.from(jpg));
  await expect(page.locator('#title')).toHaveValue('Die Band');
  await expect(page.locator('#city')).toHaveValue('Berlin');
  await expect(page.locator('#venue')).toHaveValue('Club');
  await expect(page.locator('#date')).toHaveValue('2026-11-12');
  await expect(page.locator('#status')).toContainText('2026-11-12');
  await page.getByLabel('Veranstaltungsdatum').fill('2027-01-02');
  expect(sent).toBeUndefined();
  await page.getByRole('button',{name:'Event-Issue erstellen'}).click();
  await expect(page.getByRole('link',{name:'Erstelltes Event-Issue öffnen'})).toBeVisible();
  expect(sent).toMatchObject({title:'Die Band',artists:['Die Band'],city:'Berlin',venue:'Club',source:'Ticket.jpg',date:'2027-01-02'});
});

test('Dortmunder Plakat einschließlich Preis und datierter Bildbeschreibung', async ({page}) => {
  const name = '2027-04-12_00-00-00.jpg';
  const file = 'src/content/gallery/2027/04/12/' + name;
  await page.route('**/__issue/catalog', route => route.fulfill({ json: {
    categories:['Konzert','TBA'], artists:['die ärzte'], cities:['Dortmund'], venues:['Westfalenhalle'], organizers:[],
  }}));
  await page.goto('/__issue/');
  await page.locator('#image').setInputFiles(file);
  await expect(page.locator('#title')).toHaveValue('die ärzte');
  await expect(page.locator('#date')).toHaveValue('2027-04-12');
  await expect(page.locator('#artists')).toHaveValues(['die ärzte']);
  await expect(page.locator('#category')).toHaveValue('Konzert');
  await expect(page.locator('#city')).toHaveValue('Dortmund');
  await expect(page.locator('#venue')).toHaveValue('Westfalenhalle');
  await expect(page.locator('#country')).toHaveValue('Deutschland');
  await expect(page.locator('#price')).toHaveValue('79');
  await expect(page.locator('#notes')).toHaveValue(/Eine Gänsehaut/);
  await expect(page.locator('#archive')).toBeHidden();
  await expect(page.locator('label[for="title"]')).toHaveCSS('color','rgb(238, 238, 238)');
  await page.locator('#image').setInputFiles({name, mimeType:'image/jpeg', buffer:await sharp(file).jpeg().toBuffer()});
  await expect(page.locator('#archive')).toBeVisible();
  await expect(page.locator('#title')).toBeEmpty();
  await page.locator('#archive').click();
  await expect(page.locator('#title')).toHaveValue('die ärzte');
  await expect(page.locator('#price')).toHaveValue('79');
});

test('Fotos-Schlagwörter ergänzen das Tourplakat und die abweichende Ortsangabe bleibt sichtbar', async ({page}) => {
  const {readIssueImage, mediaImportPaths} = await import('../../scripts/event/media.ts');
  const photos = {filename:'tour.webp', description:'07.08.2027 - Broilers@Hamburg/Stadtpark',
    keywords:['€83.90','BANDA LIVE','Deutschland','Hamburg','Kingtar GmbH','Konzert','Open Air am Volkspark'],
    date:'2027:08:07 18:30:00'};
  const metadata = readIssueImage('src/content/gallery/2027/broilers-banda-live.webp', photos.filename, mediaImportPaths().exiftool, photos);
  await page.route('**/__issue/image', route => route.fulfill({json:{...metadata,photos}}));
  await page.route('**/__issue/catalog', route => route.fulfill({json:{categories:['TBA','Konzert'],
    artists:['Broilers'], cities:['Hamburg'], venues:['Stadtpark','Open Air am Volkspark'], organizers:['Kingstar GmbH']}}));
  await page.goto('/__issue/');
  await page.locator('#image').setInputFiles('src/content/gallery/2027/broilers-banda-live.webp');
  await expect(page.locator('#title')).toHaveValue('Broilers');
  await expect(page.locator('#date')).toHaveValue('2027-08-07');
  await expect(page.locator('#price')).toHaveValue('83.9');
  await expect(page.locator('#country')).toHaveValue('Deutschland');
  await expect(page.locator('#venue')).toHaveValue('Open Air am Volkspark');
  await expect(page.locator('#notes')).toHaveValue(/Spielstätte laut Beschreibung: Stadtpark/);
  await expect(page.locator('#notes')).toHaveValue(/Kingtar GmbH/);
  await page.getByText('Metadaten der Vorlage').click();
  await expect(page.locator('#metadata')).toContainText('18:30');
  const intake = page.getByRole('region', {name:'Plakat oder Ticket'});
  const github = page.getByRole('region', {name:'GitHub-Zuordnung'});
  await expect(intake.locator('#preview')).toBeVisible();
  await expect(github.locator('#artists')).toHaveValues(['Broilers']);
  await page.setViewportSize({width:1100,height:800});
  await page.getByText('Metadaten der Vorlage').click();
  const venueRow = page.getByRole('row').filter({has:page.locator('#venue')});
  await expect(venueRow.locator('[data-source="venue"]')).toHaveText('Stadtpark · Open Air am Volkspark');
  await page.locator('#title').fill('Redigierter Titel');
  await expect(page.locator('[data-source="title"]')).toHaveText('Broilers');
  await page.setViewportSize({width:1100,height:720});
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(720);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
