// Entry actions now start a game directly, without a goal preview modal.
async function startGame(page,selector='.start-button'){
 await page.locator(selector).click();
 if(selector.includes('level-path')){await dismissMapFlower(page);await page.locator('.map-bottom [data-action=start]').click();}
 await page.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false');
}
async function openFlower(page){await page.locator('.result-modal [data-action=flower]').click();await page.locator('.flower-modal').waitFor();}
async function dismissMapFlower(page){if(await page.locator('.map-page').count() && await page.locator('.flower-modal').count())await page.locator('.flower-modal .modal-close').click();}
module.exports={startGame,openFlower,dismissMapFlower};
