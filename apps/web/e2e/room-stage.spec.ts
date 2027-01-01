import { expect, test, type Page } from '@playwright/test';

// The room as a festival (DESIGN.md "The room", decision 14), on the dev
// fixture: the YouTube player is on the stage screen, at least 200x200, and
// nothing ever covers it, menus and dialogs included. Everyone in the room is
// within reach, and the queue keeps its covers.

const FIXTURE = '/room/SALABIA?fixture=room&yt=1';
const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

// What sits over the player: every 8px of it, edges included, is hit-tested.
function covering(page: Page): Promise<{ width: number; height: number; over: string[] }> {
  return page.evaluate(() => {
    const player = document.getElementById('youtube-player')!;
    const r = player.getBoundingClientRect();
    const modal = document.querySelector('dialog:modal');
    const over = new Set<string>();
    for (let x = r.left + 1; x < r.right; x += 8) {
      for (let y = r.top + 1; y < r.bottom; y += 8) {
        const hit = document.elementFromPoint(x, y);
        // Native modals make the background inert. Chrome can return the
        // document root here, so also compare painted pixels in the modal tests.
        if (modal && hit === document.documentElement) continue;
        if (hit !== player) over.add(hit ? `${hit.tagName}.${hit.getAttribute('class')}` : 'outside the window');
      }
    }
    return { width: r.width, height: r.height, over: [...over] };
  });
}

async function expectClearPlayer(page: Page, when: string) {
  // Poll: a menu or dialog may still be sliding into place.
  await expect.poll(async () => (await covering(page)).over, { message: when }).toEqual([]);
  const { width, height } = await covering(page);
  expect(width, when).toBeGreaterThanOrEqual(200);
  expect(height, when).toBeGreaterThanOrEqual(200);
}

for (const viewport of SIZES) {
  test.describe(`the room at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });
    const phone = viewport.width < 768;

    test('nothing covers the player: at rest, menus, dialogs, every tab', async ({ page }) => {
      await page.goto(`${FIXTURE}&as=host`);
      await expect(page.locator('#youtube-player')).toBeVisible();
      await expectClearPlayer(page, 'at rest');

      await page.getByRole('button', { name: /^Menu de/ }).click();
      await expect(page.locator('.r4-menu--user')).toBeVisible();
      await expectClearPlayer(page, 'avatar menu open');
      await page.getByRole('button', { name: 'Trocar personagem' }).click();
      await expect(page.locator('.r4-menu__chars')).toBeVisible();
      await expectClearPlayer(page, 'character picker open');
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: 'Mais opções da faixa' }).click();
      await expect(page.getByRole('button', { name: 'Letra' })).toBeVisible();
      await expectClearPlayer(page, 'track menu open');
      await page.keyboard.press('Escape');

      await page.getByTitle('Caio', { exact: true }).focus();
      await page.getByRole('button', { name: 'Papéis de Caio' }).click();
      await expect(page.getByRole('group', { name: 'Ações para Caio' })).toBeVisible();
      await expectClearPlayer(page, 'role menu open');
      await page.getByRole('button', { name: 'Passar anfitrião' }).click();
      await expect(page.getByRole('dialog', { name: /Passar o anfitrião/ })).toBeVisible();
      await expectClearPlayer(page, 'hand-over dialog open');
      await page.keyboard.press('Escape');

      if (!phone) return;
      for (const tab of ['Fila', 'Chat']) {
        await page.getByRole('tab', { name: tab, exact: true }).click();
        await expectClearPlayer(page, `tab ${tab}`);
      }
    });

    test('a full room: "+N" is in view without scrolling and opens everyone', async ({ page }) => {
      // 14 people fit side by side on the desktop: the whole room is drawn and no
      // button is needed. A phone draws the first ones and says how many are left.
      await page.goto(`${FIXTURE}&members=14&as=host`);
      const people = page.locator('.r4-ls__member');
      await expect(people.first()).toBeVisible();
      const more = page.locator('.r4-ls__more');
      if (phone) {
        await expect(more).toBeInViewport({ ratio: 1 });
        const drawn = await people.count();
        await expect(more).toContainText(`+${14 - drawn}`);
        await more.click();
      } else {
        await expect(more).toBeHidden();
      }
      await expect(people).toHaveCount(14);
      await expect(page.getByRole('button', { name: /^Remover .* da sala$/ })).toHaveCount(13);

      // The last person answers to the host, wherever they stand in the row.
      await page.getByTitle('Pessoa 14', { exact: true }).focus();
      await expect(page.getByRole('button', { name: 'Remover Pessoa 14 da sala' })).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test('the queue shows the cover beside its number, and the row says who is who', async ({ page }) => {
      await page.goto(FIXTURE);
      const you = page.locator('.r4-ls__member[data-me]');
      await expect(you).toContainText('Você');
      await expect(you.getByText('em sintonia')).toBeInViewport();
      await expect(page.locator('.r4-ls__member', { hasText: 'Caio' }).getByText('admin')).toBeInViewport();

      if (phone) await page.getByRole('tab', { name: 'Fila', exact: true }).click();
      const cover = page.getByTestId('queue-item').first().locator('.fq-art img');
      await expect(cover).toBeInViewport();
      const box = await cover.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(40);
      expect(await cover.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    });

    test('Modo palco and back: the same player node, clear again', async ({ page }) => {
      await page.goto(FIXTURE);
      await page.locator('#youtube-player').evaluate((el) => { el.dataset.probe = 'same'; });
      const toggle = page.locator('.r4-palco-toggle');
      await toggle.click();
      await expect(page.locator('.room')).toHaveAttribute('data-view', 'palco');
      await toggle.click();
      await expect(page.locator('.room')).toHaveAttribute('data-scene', 'stage');
      await expect(page.locator('#youtube-player')).toHaveAttribute('data-probe', 'same');
      await expectClearPlayer(page, 'after Modo palco');
    });
  });
}

test('fixture roles leave an existing guest identity and proof intact', async ({ page }) => {
  await page.goto(FIXTURE);
  await expect(page.locator('#youtube-player')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('cojam_uid'))).toBeNull();
  await page.addInitScript(() => {
    localStorage.setItem('cojam_uid', 'guest-id');
    localStorage.setItem('cojam_token', 'guest-proof');
  });
  for (const role of ['host', 'owner']) {
    await page.goto(`${FIXTURE}&as=${role}`);
    await expect(page.locator('#youtube-player')).toBeVisible();
    expect(await page.evaluate(() => [localStorage.cojam_uid, localStorage.cojam_token])).toEqual(['guest-id', 'guest-proof']);
  }
});

for (const action of ['Denunciar sala', 'Compartilhar tela']) {
  test(`short phone: ${action} keeps the player clear and controls reachable`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    if (action === 'Compartilhar tela') {
      await page.route('**/env.js', async (route) => {
        const response = await route.fetch();
        await route.fulfill({
          response,
          body: (await response.text()) +
            ';window.__COJAM_ENV__.features=Object.assign({},window.__COJAM_ENV__.features,{screenShare:true});',
        });
      });
    }
    await page.goto(`${FIXTURE}&as=host`);
    await expect(page.locator('#youtube-player')).toBeVisible();
    if (action === 'Denunciar sala') await page.getByRole('button', { name: /^Menu de/ }).click();
    await page.getByRole('button', { name: action, exact: true }).click();
    const modal = page.locator('dialog:modal');
    await expect(modal).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('cojam_uid'))).toBeNull();
    const player = page.locator('#youtube-player');
    const box = (await player.boundingBox())!;
    const panel = (await modal.boundingBox())!;
    expect(panel.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(panel.height).toBeGreaterThanOrEqual(100);
    expect(await modal.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    await expectClearPlayer(page, action);
    await expect(player).toBeInViewport({ ratio: 1 });

    // showModal makes the background inert. Compare the actual painted player
    // with the same crop without the dialog and its backdrop.
    const pixels = await page.screenshot({ clip: box });
    const clear = await page.screenshot({ clip: box, style: 'dialog:modal, dialog:modal::backdrop { opacity: 0 !important; }' });
    expect(pixels.equals(clear)).toBe(true);
    expect(await modal.evaluate(el => el.contains(document.activeElement))).toBe(true);
    const cancel = modal.getByRole('button', { name: 'Cancelar' });
    await cancel.focus();
    await expect(cancel).toBeInViewport();
    await expect(cancel).toBeFocused();
    await expectClearPlayer(page, 'after scrolling the dialog');
    if (action === 'Denunciar sala') await page.keyboard.press('Escape');
    else await cancel.click();
    await expect(modal).toHaveCount(0);
  });
}
