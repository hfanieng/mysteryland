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
