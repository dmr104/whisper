# Change Log

All notable changes to the "whisperedit" extension will be documented in this file.

## 1. Initial release 1.0.0, July 2025

I have not included unit tests or integration tests.

## 2. Bug fixes and feature update in 2.0.0, December 2026

### There was a minor but significant bug whereby html characters such as "$nbsp;" got written into the data that the extension was outputting.  This bug remained in existence until now. It is now fixed, and hopefully other html characters, such as "$gt;" should not appear in the data output neither.

I subsequently have fixed a tonne of these, such as:
```ts
const htmlEscapeCharMap: Record<string, string> = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&amp;": "&", "`": "\`", "{": "\{", "}": "\}" };
const regexHtmlEscape = new RegExp(Object.keys(htmlEscapeCharMap).join("|"), "g");
```
The normal characters (not initiated by an ampersand) were breaking both strings and json structures.  Working now.

---

#### NEW FEATURE ALERT!!!

### You can now control the size of the font within the webview.  Within your working folder (the folder open within your workspace) add the file `settings.json` with the following user-definable content:
```json
{
    "whisperEdit.webviewFontSize": 14
}
```
Alternatively, open the command palette (Ctrl+shift+p), and open "Preferences: Open User Settings (JSON)", and insert `"whisperEdit.webviewFontSize": 14` there. It may be preferrable to keep this close to a visible size close to the `"editor.fontSize"` (which it will default to otherwise, if no whisperEdit.webviewFontSize is set) because this way when you do Ctrl+'+', or Ctrl+'-', altering the text size in the browser, the discrepancy between the ratio changes will not be too much.  Under the hood, within `extension.ts`, I have set this up as:
```ts
const config = vscode.workspace.getConfiguration('whisperEdit');
const myWebviewFontSize: number = config.get<number>('webviewFontSize', 0);
const fontSize: number | string = myWebviewFontSize > 0 ? `${myWebviewFontSize}px` : 'var(--vscode-editor-font-size)';
```
You may need to run `Developer: Reload Window` from the Command Palette for this to have taken effect.

#### I have also found and corrected a bug whereby if the totality of all the content from a div was deleted, the div would disappear from the webview, both vanishing erroneously, and misleading the user into thinking that its content would be deleted: which it was not. Now it is, and the div does not disappear, but remains.  This is well and good.

#### Another thing I have corrected is such that when the user exports all formats, whereby one of these formats is html, a comment beginning and ending in < or >, such as `<put comment here>`, will be transmuted into the html output format as `&lt;put comment here>`. But other formatting such as `<strong>`, `<u>`, and `<em>` will be preserved as formatting tags for the html viewer.  The ground truth for this remark will be found within the json file as `\u003c\u200cput comment here>`, whereby the '\u003c\u200' gets rendered by the vscode editor usually into some rendition of viewing the unicode characters. From this ground truth, these unicode characters are transmuted into `&lt;put comment here>` within the output html.  I chose this because most html readers, and in particular MSWord will not choke upon the `>` character, but a `<` character is interpreted as starting a tab, and would result into text becoming invisible and disappearing within MSWord otherwise.  This appears to work, so let's call it a new feature!  The code which implements this within `extension.ts` is as:
```ts
let myMainJsonDataRecord = mainJsonDataRecord.text.replace(/\u003c\u200c/g, '&lt;');
myMainJsonDataRecord = myMainJsonDataRecord.replace(/(\s+)(?:<)+(\s+)/g, '$1&lt;$2'); // for "some < stuff"
```

#### A major refactoring of the function `applyFormat` within `subtitles.js` has occurred. It occurred to me that the original code was poorly designed, and indeed prone to glitches as it was a buggy implementation.  This was because I did not interact with the DOM very effectively, focusing indeed upon the proof of concept of interacting with the vscode API backend.  The UI of where a user makes selections in the document is now much improved, and the code is readable logically. I am talking about the `subtitles.js` file. 

#### NEW FEATURE ALERT!!!

### I have added the `scrub` button so that you can remove (srub) all the inline formatting within a given div, without having to go through all of the undo history.  

Good idea, this was, of mine.  This `scrub` button will also eradicate the `<br>` elements from the ground truth of the segments within the JSON file, although you can probably get a similar effect by using the delete key.

#### I have completely refactored the codebase entirely, both by the user interface within the file as "subtitles.js" and also parts of the backend, by a total revamp of "webviewManager.ts" ; this refactoring has been a full-time job for 4 week solidly. 

#### The only "feature" (UI bug) I cannot eliminate is when you double-click upon a word in the webview and make it bold, and then want to alter the beginning of the next word in a non-bold way, the bold will extend over the space boundary to the beginning of the next word.  The way the user can avoid this problem is by manually selecting the original word to avoid the space between.  This way, by not double-clicking, the objective as to not alter the beginning of the next word in a non-bold way can be achieved.

#### The UX is now debugged and vastly improved. The user truly can have open 2 or more bunches of textEditors (at the centre of each bunch), each with its associated open webviews (grapes). The exportToAllFormats now DOES save from whatever webview is currently in focus, updating, of course, the specific textEditor at the centre of its bunch. 

# The project now appears to be of production-ready quality.  Okay.  Let's rock and roll.

# Codicil to all this.  
Upon my own investigations I have discovered, it is possible to create a whisper file output which has missing segment, with a missing id field.  This extension assumes and relies upon there being a consecutive numbering of id segments, so beware.  

Also be aware that the ground truth is always within the segments fields of the output spat out from OpenAI Whisper. It is not within the main text field, but within the text field of each segment.  The webview will populate both the main text field and the JSON segments.  So, if you need to change something within the JSON, make sure that all your erstwhile webviews pertaining to this JSON file have all been closed, make the necessary changes to the JSON segments, and then save this JSON file within this textEditor, and the issue the createOrShowWebview command to read from these JSON segments to populate the initial webview. This procedure is quite delicate, and if you are not careful you may lose data in a circular direction, if, say, you made a change to the textEditor when a webview pertaining to it was open.  This change to the ground truth would not be reflected into the initial webview, nor any of the others, unless an initial webview is initially opened from this textEditor, which _does_ imply that there are not pertaining webviews already open at this time.  