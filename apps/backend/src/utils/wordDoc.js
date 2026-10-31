// Word document (.docx) → Markdown, for the same indexing pipeline Google
// Docs use: mammoth turns the .docx into clean HTML (headings, lists, tables,
// bold/italic, links), turndown turns that into Markdown.
const mammoth = require('mammoth');
const TurndownService = require('turndown');
const { gfm } = require('turndown-plugin-gfm');

const MAX_DOC_CHARS = 600_000;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

const turndown = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
turndown.use(gfm);
// Images carry no text for the index; count them so the owner is told.
turndown.addRule('dropImages', { filter: 'img', replacement: () => '' });

// mammoth wraps every cell's text in <p> and marks no header row, which the
// GFM table rule does not recognise — it would leave raw HTML in the index.
// Flatten cell paragraphs and promote each table's first row to a header.
const tidyTables = (html) => html
  .replace(/<td([^>]*)>([\s\S]*?)<\/td>/gi, (_, attrs, inner) => `<td${attrs}>${inner.replace(/<\/p>\s*<p[^>]*>/gi, ' ').replace(/<\/?p[^>]*>/gi, '').trim()}</td>`)
  .replace(/<table>\s*(?:<tbody>)?\s*<tr>([\s\S]*?)<\/tr>/gi, (_, firstRow) =>
    `<table><thead><tr>${firstRow.replace(/<td/gi, '<th').replace(/<\/td>/gi, '</th>')}</tr></thead><tbody>`)
  .replace(/<\/tbody>\s*<\/tbody>/gi, '</tbody>');

// Returns { markdown, images, warnings }.
const docxToMarkdown = async (buffer) => {
  let result;
  try {
    result = await mammoth.convertToHtml({ buffer }, {
      styleMap: [
        "p[style-name='Title'] => h1:fresh",
        "p[style-name='Subtitle'] => h2:fresh",
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
        "p[style-name='Heading 4'] => h4:fresh",
      ],
    });
  } catch (e) {
    throw badRequest(`Could not read this file as a Word document (${e.message}). Only .docx is supported; save older .doc files as .docx first.`);
  }
  const images = (result.value.match(/<img\b/gi) || []).length;
  let markdown = turndown.turndown(tidyTables(result.value))
    .replace(/ /g, ' ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^-\s{3}/gm, '- ')
    .trim();
  if (markdown.length > MAX_DOC_CHARS) {
    throw badRequest(`This document is too large to connect (${Math.round(markdown.length / 1000)}k characters; limit ${MAX_DOC_CHARS / 1000}k). Split it or connect a shorter one.`);
  }
  if (!markdown.trim()) throw badRequest('This document has no readable text — images and drawings are not indexed.');
  return { markdown, images, warnings: (result.messages || []).map((m) => m.message).slice(0, 5) };
};

module.exports = { docxToMarkdown, MAX_DOC_CHARS };
