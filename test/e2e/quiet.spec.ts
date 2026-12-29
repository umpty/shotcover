import { checked, openPicture, savePicture } from './flow.ts';
import { test } from './site.ts';

test('the page says nothing in its console while it reads a picture and the file it saved', async ({
  page,
}) => {
  await page.goto('');
  for (const file of ['03-term-ls-dark2x', '05-mail-dark', '08-invoice-nl', '20-mail-de']) {
    await openPicture(page, `test/corpus/review/${file}.png`);
    await savePicture(page);
    await checked(page);
  }
});
