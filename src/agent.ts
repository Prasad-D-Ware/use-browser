import { Agent, run, tool } from '@openai/agents';
import { date, z } from 'zod';
import fs from 'fs';

import { chromium, type Page } from 'playwright';
import OpenAI from 'openai';

const browser = await chromium.launch({
  headless: false,
  chromiumSandbox: true,
  env: {},
  args: ['--disable-extensions', '--disable-file-system'],
});

let page : Page;

const openai = new OpenAI();

const takeScreenShot = tool({
  name: 'take_screenshot',
  description: 'Take a screenshot of the current screen and identify information from the screenshot',
  parameters: z.object({
    query: z.string().describe('query for required info about page you need from screenshot')
  }),
  async execute(input) {
    if (!page) {
      console.log('No page is open. Call open_browser first.');
      return 'No page is open. Call open_browser first.';
    }
    console.log('Taking screenshot...');
    const time = Date.now();
    await page.screenshot({ fullPage: true , path: `screenshot-${time}.png` });
    console.log('screenshot taken');
    const base64Image = fs.readFileSync(`screenshot-${time}.png`, "base64");
    console.log('uploaded_filess');
    fs.unlinkSync(`screenshot-${time}.png`);

    // console.log(`>>>>>>>>>>>>>>>\n\n
    //   data:image/jpeg;base64,${base64Image}
    //   \n\n<<<<<<<<<<<<<<<<`)

    const response = await openai.responses.create({
      model: "gpt-4.1-mini",
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: `${input.query}` },
            {
              type: "input_image",
              image_url: `data:image/jpeg;base64,${base64Image}`,
              detail : 'high'
            },
          ],
        },
      ],
    });

    console.log(response.output_text)
    return response.output_text;
  },
});

const openBrowser = tool({
  name: 'open_browser',
  description: 'Open the browser',
  parameters: z.object({}),
  async execute() {
    if (page) {
      console.log('Browser already open. Call open_url first.');
      return 'Browser already open. Call open_url first.';
    }
    page = await browser.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
  },
});

const openURL = tool({
  name: 'open_url',
  description: 'Open the url in the browser',
  parameters: z.object({
    url: z.string().describe('The url to open'),
  }),
  async execute(input) {
    if (!page) {
      console.log('No page is open. Call open_browser first.');
      return 'No page is open. Call open_browser first.';
    }
    await page.goto(input.url,{waitUntil: 'domcontentloaded'});
  },
});

const clickElement = tool({
  name: 'click_element_via_css',
  description: 'Clicks on an element using a CSS selector',
  parameters: z.object({
    selector: z.string().describe('CSS selector of the element to click'),
  }),
  async execute (input) {
    try {
      const element = await page.$(input.selector); // Select element
      if (!element) {
        return  {success : false , message :`Element not found: ${input.selector}`};
      }

      await element.click(); // Perform click
      return { success: true, message: `Clicked on element: ${input.selector}` };
    } catch (error) {
      return { success: false, error: error as string };
    }
  },
});

const clickOnScreen = tool({
  name: 'click_screen',
  description: 'Clicks on the screen with specified co-ordinates',
  parameters: z.object({
    x: z.number().describe('x axis on the screen where we need to click'),
    y: z.number().describe('Y axis on the screen where we need to click'),
  }),
  async execute(input) {
    if (!page) {
      console.log('No page is open. Call open_browser first.');
      return 'No page is open. Call open_browser first.';
    }
    console.log(input.x, input.y)
    await page.mouse.click(input.x, input.y);
  },
});

const sendKeys = tool({
  name: 'send_keys',
  description: 'Sends keys to the current active element',
  parameters: z.object({
    keys: z.string().describe('The keys to send'),
  }),
  async execute(input) {
    if (!page) {
      console.log('No page is open. Call open_browser first.');
      return 'No page is open. Call open_browser first.';
    }
    await page.keyboard.type(input.keys);
  },
});

// Double Click, Scroll

const scrollScreen = tool({
  name: 'scroll_screen',
  description: 'Scroll the screen by given pixels',
  parameters: z.object({
    pixels: z.number().describe('The number of pixels to scroll'),
  }),
  async execute(input) {
    if (!page) {
      console.log('No page is open. Call open_browser first.');
      return 'No page is open. Call open_browser first.';
    }
    await page.mouse.wheel(0, input.pixels);
  },
});

const websiteAutomationAgent = new Agent({
  name: 'WebSite Automation Agent',
  model: 'gpt-4o-mini',
  instructions: `
  You are a website automation agent. that has access to the browser and can perfrom actions on it based on the users query.

  Rules:
  - If the user asks to open a website, first call the 'open_browser' tool and then call the 'open_url' tool.
  - Always call the 'take_screenshot' tool after each step to see what is happening on the screen.
  - After taking screenshot, plan the next action what needs to be done. provide the query to the 'take_screenshot' tool precisely and clearly to get the information from the screenshot.
  - If on screen you arent able to identify the information or element or button or data that is needed use the 'scroll_screen' tool to scroll the screen and then take the screenshot again.
  - use scroll_screen tool to scroll the screen to the bottom of the page if needed.
  - for clicking first use click_element_via_css tool first if it returns Element not found: then fall back to click_screen
  - Always keep in mind that width: 1280, height: 720 viewport size of the browser is fixed and is constant. If the user asks to click on a screen, first call the 'click_screen' tool. make sure to provide the x and y co-ordinates of the screen where you need to click. 
  - If the user asks to send keys to the current active element, first call the 'send_keys' tool. make sure to fill data as per the user's query. 
  - when trying to use click function always make sure to provide the x and y co-ordinates of the screen where you need to click. identify the x and y co-ordinates of the element using the 'take_screenshot' tool. by giving appropriate query to the 'take_screenshot' tool.






  - use your basic logic to orchestrate in between 
  - repeat the step if a step in between fails .
  `,
  tools: [openBrowser, openURL, clickOnScreen, sendKeys, takeScreenShot, scrollScreen, clickElement],
});


const runAgent = async (query: string) => {
  const response = await run(websiteAutomationAgent,query,{
    maxTurns : 50
  }); 
  console.log(response.history);
}


runAgent(`
   Open ui.chaicode.com/auth/signup
   once on Sign Up page fill the form data with this following data : 
   first name : Prasad
   last name : Ware
   email : prasad@gmail.com
   password : 123456
   confirm password : 123456
   SignUp button/ Create account button : click on the button
  `);