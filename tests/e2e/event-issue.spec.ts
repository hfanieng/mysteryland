import { expect, test } from '@playwright/test';
import sharp from 'sharp';

test('Bildablage übernimmt eingebettete Eventdaten in einen korrigierbaren Issue-Entwurf', async ({ page }) => {
  const jpg = await sharp({create:{width:8,height:8,channels:3,background:'white'}})
    .withExif({IFD0:{ImageDescription:'14.11.2026 - Die Band@Berlin/Club'},IFD2:{DateTimeOriginal:'2026:11:12 12:00:00'}}).jpeg().toBuffer();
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
  await expect(page.locator('#status')).not.toContainText('Angaben prüfen');
  await page.getByLabel('Veranstaltungsdatum',{exact:true}).fill('2027-01-02');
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
  await expect(page.locator('label[for=artists]')).toHaveText('Artist');
  await expect(page.locator('[data-source=artists]')).toHaveText('die ärzte');
  await expect(page.locator('#artists')).toHaveValues(['die ärzte']);
  await expect(page.locator('[data-evidence=artists]')).toHaveText('—');
  await expect(page.locator('[data-evidence=date] dt')).toHaveText(['Aufnahmedatum']);
  await expect(page.locator('[data-evidence] dt').filter({hasText:/Schlagwort|Stichwörter/})).toHaveCount(0);
  await expect(page.locator('#category')).toHaveValue('Konzert');
  await expect(page.locator('#city')).toHaveValue('Dortmund');
  await expect(page.locator('#venue')).toHaveValue('Westfalenhalle');
  await expect(page.locator('#country')).toHaveValue('Deutschland');
  await expect(page.locator('#price')).toHaveValue('79');
  await expect(page.locator('#notes')).toHaveValue(/Eine Gänsehaut/);
  await expect(page.locator('#archive')).toBeHidden();
  await expect(page.locator('label[for="title"]')).toHaveCSS('color','rgb(238, 238, 238)');
  // The archive fallback requires a file without a corresponding Photos selection.
  const {readIssueImage, mediaImportPaths} = await import('../../scripts/event/media.ts');
  const archive = readIssueImage(file, name, mediaImportPaths().exiftool);
  await page.route('**/__issue/image', route => route.fulfill({json:{keywords:[],metadata:[],archive}}));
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
  await expect(page.locator('#notes')).toHaveValue(/Venue laut Beschreibung: Stadtpark/);
  await expect(page.locator('#notes')).toHaveValue(/Kingtar GmbH/);
  await expect(page.locator('[data-evidence=date]')).toContainText('18:30');
  await expect(page.locator('#status')).toBeEmpty();
  const intake = page.getByRole('region', {name:'Plakat oder Ticket'});
  const github = page.getByRole('region', {name:'GitHub-Zuordnung'});
  await expect(intake.locator('#preview')).toBeVisible();
  await expect(github.locator('#artists')).toHaveValues(['Broilers']);
  await page.setViewportSize({width:1100,height:800});
  const venueRow = page.getByRole('row').filter({has:page.locator('#venue')});
  await expect(venueRow.locator('[data-source="venue"]')).toHaveText('Stadtpark · Open Air am Volkspark');
  await page.locator('#title').fill('Redigierter Titel');
  await expect(page.locator('[data-source="title"]')).toHaveText('Broilers');
  await page.setViewportSize({width:1920,height:1080});
  const table = (await page.getByRole('table').boundingBox())!;
  expect(table.width).toBeGreaterThan(1800);
  expect(table.height).toBeGreaterThan(680);
  const action = (await page.getByRole('button',{name:'Event-Issue erstellen'}).boundingBox())!;
  expect(action.y + action.height).toBeGreaterThan(1000);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
  await page.setViewportSize({width:1100,height:720});
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(720);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('verlinkt #105 vor der Erstellung und prüft das korrigierte Datum erneut', async ({page}) => {
  const locationFields = [
    {name:'Start date', values:[{name:'2027-04-12'}]},
    {name:'City', values:[{name:'Dortmund'}]},
    {name:'Venue', values:[{name:'Westfalenhalle'}]},
  ];
  await page.route('**/__issue/catalog', route => route.fulfill({ json: {
    categories:['Konzert','TBA'], artists:['die ärzte'], cities:['Dortmund'], venues:['Westfalenhalle'], organizers:[],
    issues:[{number:105,title:'die ärzte@Dortmund/Westfalenhalle',date:'2027-04-12',state:'OPEN',
      artists:['die ärzte'],labels:[{name:'die ärzte',color:'0052cc'}],fields:[...locationFields,{name:'Preis',values:[{name:'79'}]}],city:'Dortmund',venue:'Westfalenhalle',url:'https://github.com/hfanieng/mysteryland/issues/105'}],
  }}));
  await page.goto('/__issue/');
  await page.locator('#image').setInputFiles('src/content/gallery/2027/04/12/2027-04-12_00-00-00.jpg');
  await page.setViewportSize({width:1920,height:1080});
  await expect(page.locator('#existing a')).toHaveAttribute('href','https://github.com/hfanieng/mysteryland/issues/105');
  await expect(page.locator('[data-stored=price]')).toHaveText('79');
  await expect(page.locator('[data-stored=artists] .gh-value')).toHaveText('die ärzte');
  await page.getByRole('button',{name:'Zum Vergleich auswählen'}).click();
  await page.locator('#price').fill('69');
  const priceRow = page.getByRole('row').filter({has:page.locator('#price')});
  await expect(priceRow.locator('[data-evidence]')).toContainText('€79.00');
  await expect(priceRow.locator('[data-source]')).toHaveText('79,00 €');
  const applyPrice = page.locator('[data-actions=price]').getByRole('button',{name:'GitHub-Wert übernehmen'});
  await applyPrice.click();
  await expect(page.locator('#price')).toHaveValue('79');
  await expect(applyPrice).toHaveCount(0);
  await page.locator('[data-actions=title]').getByRole('button',{name:'GitHub-Wert übernehmen'}).click();
  await expect(page.locator('#title')).toHaveValue('die ärzte@Dortmund/Westfalenhalle');
  await expect(page.locator('button.primary')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
  const storedIssue = {number:105,title:'die ärzte@Dortmund/Westfalenhalle',date:'2027-04-12',state:'OPEN',
    artists:['die ärzte'],labels:[{name:'die ärzte',color:'0052cc'}],fields:[...locationFields,{name:'Preis',values:[{name:'69'}]}],
    city:'Dortmund',venue:'Westfalenhalle',url:'https://github.com/hfanieng/mysteryland/issues/105'};
  await page.route('**/__issue/update', route => {
    expect(route.request().postDataJSON()).toEqual({number:105,change:{kind:'field',name:'Preis',expected:['79'],proposed:['69']}});
    return route.fulfill({json:{issue:storedIssue}});
  });
  await page.locator('#date').fill('2027-04-14');
  await page.locator('#price').fill('69');
  const save = page.getByRole('button',{name:'Ausgewählte Änderungen speichern'});
  await expect(save).toBeDisabled();
  await priceRow.getByRole('checkbox',{name:'Vorschlag in #105 speichern'}).check();
  await expect(page.locator('#select-changes')).toHaveJSProperty('indeterminate',true);
  await save.click();
  await expect(priceRow.locator('[data-stored]')).toHaveText('69');
  await expect(priceRow.locator('[data-source]')).toHaveText('79,00 €');
  await expect(page.locator('[data-review=price]')).toHaveText('Übernommen');
  await expect(page.locator('[data-review=date]')).toHaveText('Offen');
  const pendingDate = page.locator('[data-actions=date]').getByRole('checkbox',{name:'Vorschlag in #105 speichern'});
  await expect(pendingDate).not.toBeChecked();
  await page.locator('#select-changes').check();
  await expect(pendingDate).toBeChecked();
  await page.locator('#select-changes').uncheck();
  await expect(pendingDate).not.toBeChecked();
  await page.route('**/__issue/update', route => {
    expect(route.request().postDataJSON().change.name).toBe('Start date');
    return route.fulfill({status:409,json:{issue:storedIssue,conflict:'GitHub-Wert wurde zwischenzeitlich geändert.'}});
  });
  await pendingDate.check();
  await save.click();
  await expect(page.locator('[data-review=date] .status-badge--error')).toHaveText('Offen');
  await expect(page.locator('[data-review=price]')).toHaveText('Übernommen');

  await page.getByRole('button',{name:'Vergleichsauswahl lösen'}).click();
  await expect(page.locator('#existing a')).toHaveCount(0);
  await expect(page.locator('[data-stored=price]')).toHaveText('—');
  await expect(page.locator('button.primary')).toBeVisible();
});
