import * as vscode from 'vscode';
import { SubtitlesPanel } from './subtitlesPanel';
import { SubtitlesWebviewViewProvider } from './subtitlesWebviewViewProvider';
import { WebviewManager, ReturnValue } from './webviewManager';
import { ActivityWebviewViewProvider } from './activitybarWebviewViewProvider';
import { WhisperFormatter } from './outputFileFormatter';

export function activate(context: vscode.ExtensionContext){

    // The first time a webview is populated we want to read from the file on disk.
    // When a webview is split we populate the new webview from the one which 
    // was split.

    // ----------
    // | webview |--
    // ----------  /|\
    //      |       |                           ------
    //     \|/       --------------------------| disk |
    // ----------                               ------
    // | webview |
    // ----------

    // Subsequent to this, any change to a webview should lead to and cause a matching dynamic granular change 
    // sent to all other webviews.
    
    // WebviewManager is an implementation of vscode.Disposable;  this makes things very convienient as 
    // the disposable done to documentWebviews is managed within it. The viewStateDisposable is a vscode.Disposable 
    // that is returned by the event as .onDidChangeViewState on a webview panel. This event as .onDidChangeViewState 
    // sets up this disposable, which becomes ultimately disposed when viewStateDisposable is called by the event as 
    // .onDidDispose upon the same webview panel within the public functions as createOrShowWebview and splitWebview, 
    // both within the class as WebviewManager. The event as .onDidDipose within createOrShowView (webviewManager) 
    // deletes a key-value pair when the webview becomes closed manually or programmatically individually.

    // The instance of the WebviewManager lingers and survives after the lifetime of the activate function has expired.  
    // This is essential because references to functional informational state information are kept within the following 
    // instances of these classes many of which need to be referred to AFTER the active() function is completed.

    // The class as WebviewManager contains such state informational variables as the variable as 
    // currentActiveDocumentUriString

    // The WebviewManager is one of the main dudes in our programming arsenal   
    const webviewManager = new WebviewManager();

    // The html for the webview is part of the SubtitlesPanel class. So we need an instance of it. We are 
    // creating an html skeleton
    const mySubtitlesPanel = new SubtitlesPanel(context);

    // Initiate the WebviewViewProvider
    const mySubtitlesWebviewViewProvider = new SubtitlesWebviewViewProvider(context.extensionUri);

    //Initiate another for the activity bar button webview view
    const myActivitybarWebviewviewProvider = new ActivityWebviewViewProvider(context.extensionUri);

    // We need this AI generated class to format the outputs in order to export
    const myWhisperFormatter = new WhisperFormatter();

    // We need the following logic to be used within the css of our webview
    const config = vscode.workspace.getConfiguration('whisperEdit');
    const myWebviewFontSize: number = config.get<number>('webviewFontSize', 0);
    const fontSize: number | string = myWebviewFontSize > 0 ? `${myWebviewFontSize}px` : 'var(--vscode-editor-font-size)';
    
    const commandDisposable001 = vscode.commands.registerCommand("whisperedit.createOrShowWebview", () => {
                                  // I M P O R T A N T ! ! ! ! 
        // We want that each each webview creation will only happen once.  Thereafter we will 
        // run the command splitWebview if we want another webView by any TextDocument. This is a good 
        // user experience. If the user runs createOrShowWebview from an active webview then 
        // activeTextEditor becomes the value as undefined.

        // This will allow us to decide whether the focus is within a webview or the TextEditor.    
       
        const presentActiveTextEditor: vscode.TextEditor | undefined  = vscode.window.activeTextEditor;
        const presentActiveDocument: vscode.TextDocument | undefined = presentActiveTextEditor?.document;
        const presentActiveDocumentUriString: string | undefined = presentActiveDocument?.uri.toString();

        // The idea behind the following logic is that if no TextEditor has been opened, presentActiveDocumentUriString 
        // will be undefined, and thus currentActiveDocumentUriString will be at its default value as the empty string,  
        // but if one TextEditor has been opened previously, and a TextEditor is in focus when the extension starts, then 
        // hopefully we can use this presentActiveDocumentUriString 

        if (!presentActiveDocumentUriString){
            vscode.window.showInformationMessage( 'You need to open a JSON file which is the output of openAI whisper before you can view the text within a Webview');
            return;
        } else { // We do have a presentActiveTextEditor === true
            webviewManager.currentActiveDocumentUriString = presentActiveDocumentUriString;
        }


        
        // This is to prevent an error appearing in the console if we initiate createOrShowWebview from 
        // within an srt file, a vtt file, or a text file, or what have you, or a webview
        if (!(presentActiveDocumentUriString && /\.json$/i.test(presentActiveDocumentUriString))){
            vscode.window.showInformationMessage( 'You need to focus within a JSON file which is the output of openAI whisper before you can open a webview');
            return;
        }

        // We need to extract the first item of the array (which is the value of the key within 
        // webviewManager.primaryWebviewForDocument).  This is in order to obtain the string which is the first 
        // item of the Array within Map<string, [string, vscode.WebviewPanel]>.  We do this in order to access 
        // the recollection of which was the last active TextEditor selected.  If we have selected a non-TextEditor, 
        // i.e. a webviewPanel, then presentActiveDocumentUriString will be undefined and our 
        // registerCommand('createOrShowWebview') will return at this point

        // IMPORTANT USER EXPERIENCE!!!! Whenever the user is within even the primary webview panel, or might be 
        // within a secondary webview panel, or a tertiary or a 4th webpanel (basically anything other than the 
        // TextEditor panel) then rather than jumping Webview panels when the createOrShowWebviewPanel command is invoked, 
        // the UX will be much smoother where nothing happens upon a createOrShowWebpanel command after we already have 
        // a primary Webview panel.  There should not be any jumping around willy-nilly:  the user experience will be 
        // a stable one, not a cryptic one.  To change the  webview panel the user shall use the mouse or a builtin 
        // command perhaps attached to a keybinding. 
        let viewType: string = "whisperWebviewPanel";
        if (!presentActiveTextEditor){  // presentActiveTextEditor is undefined if we are coming from a non-TextEditor 
          return;                       // such as a webview, and the conditional return here is very important as it 
                                        // terminates our command prior to even a SHOW (revealing) to the webview within
        }                               // WebviewManager class 
        
        const returnedValue: ReturnValue = webviewManager.createOrShowWebview(viewType, 'Webview');
        // ReturnValue = { uniqueViewTypeId: string, panel: vscode.WebviewPanel, newlyCreated: boolean } | { abort: string }
        // The function createOrShowWebview returns a bare-bones webviewPanel, which is not containing any html skeleton 
        // or dynamic content
        if ("abort" in returnedValue){
            if (returnedValue.abort === "aborted") { // No active editor pertaining to a json file had been correctly opened prior than this point
                vscode.window.showInformationMessage('Cannot split webview as you need to open a JSON output document from openai whisper first, and then a webview sec, and focus the webview');
            }
            return;
        } 
        
        // Extract the boolean part of returnedValue to determine whether this is a shown webview or a newly created one
        const panelIsNewlyCreated: boolean = returnedValue.newlyCreated;

        if (!panelIsNewlyCreated){  // If the panel is not newly created, it existed already, and we have already SHOWN it.
            return;                 // Therefore do not proceed processing any further as we are not within a CREATE and 
        }                           // therefore do not wish to populate it


        // OTHERWISE WE ARE ON A CREATE, NOT A SHOW

        // So extract the webpanel part of returnedValue in order to use it as the created bare-bones unpopulated webpanel. 
        const webviewPanel: vscode.WebviewPanel = returnedValue.panel;

        // We will also need the following
        const uniqueViewTypeId: string = returnedValue.uniqueViewTypeId;   

       // Set up message listeners BEFORE setting HTML.  The disposable will be pushed onto context.subscriptions.push()
        // and therefore will be automatically cleaned up
        webviewPanel.webview.onDidReceiveMessage(
            async message => {
                switch (message.type){
                    case 'webviewReady':

                        // Now it's safe to populate the DOM
                        // presentActiveDocument was defined as a variable near to the beginning of our 
                        // registerCommand('createOrShowWebview'). Its purpose was to store a TextDocument from activeTextEditor.document

                        if (presentActiveDocument){ 
                            let mainJSonDataRecord = await mySubtitlesPanel.populateWebviewFromFile(presentActiveDocument, webviewPanel);

                            // We must also set 
                            webviewManager.primaryWebviewForDocument.set(webviewManager.currentActiveDocumentUriString, [uniqueViewTypeId, webviewPanel]);
                            // This is necessary in order that we do not reload from the JSON if the user invokes the createOrShowWebPanel 
                            // command when any of the webview grapes are currently in focus. Here SHOW is good, which is what will be 
                            // invoked, and CREATE would not be good because CREATE would create a new webview loading the JSON.  
                            // Instead, the user may SPLIT the webview, using commmandDisposable002.

                            // Note that we set the following to associate a mapping between webviewManager.currentActiveDocumentUriString
                            // and mainJsonDataRecord. 
                     
                            // We need to set a record of the mainJsonDataRecord to use within exportToFile and if the webview reload
                            webviewManager.uriToJsonMapping.set(webviewManager.currentActiveDocumentUriString, mainJSonDataRecord);

                            // primaryWebviewForDocument keeps a paired relationship record of which is the primary webview panel for 
                            // each TextDocument.  We need this importantly in order to select the primary webview panel from the 
                            // TextDocument.  IMPORTANT USER EXPERIENCE!!!! Ought this occur whenever the user is not within the 
                            // primary webview panel --- i.e. might be within a secondary webview panel, or the TextEditor panel?
                            // Answer is no. Rather than jumping Webview panels the UX would be much smoother if nothing happens upon 
                            // a createOrShowWebpanel command after we already have a primary Webview panel.  There should not be any 
                            // jumping around willy-nilly:  the user experience should be a stable one, not cryptic.  To change the
                            //  webview panel the user shall use the mouse or a builtin command perhaps attached to a keybinding.

                        }
                        break;
                    case 'updateText':
                        webviewManager.broadcastToOtherWebviews(message.id, message.segmentHTML, undefined, undefined, webviewPanel);
                        break;
                    case 'updateBlob':
                        webviewManager.broadcastToOtherWebviews(message.id, message.segmentHTML, message.mutationToReceivingUndoStack, message.objectToAddOptionallyToUndoStack, webviewPanel);
                        break;
                    case 'sendToWebviewView':
                        mySubtitlesWebviewViewProvider.updateExplorer(message.segmentHTML);
                        break;
                    default:
                        break;                                              
                }
            },
            undefined,
            context.subscriptions
        );
    
        // if this is a new panel, populate it with json from whisper output file.  We are using defensive programming here 
        // to check the value of panelIsNewlyCreated, but strictly this logic may be unnecessary
        
        if (panelIsNewlyCreated) {
            // Set up the webview content skeleton from a public function of this instance of webviewPanel.
            webviewPanel.webview.html = mySubtitlesPanel.getHtmlForWebview(webviewPanel.webview, fontSize);    
        }

        // We tell the rest of the backend that a webview is active
        webviewManager.aWebviewIsCurrentlyInFocus = true;
                            
    });

    const eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor(async editor => {
      
        // The API of onDidChangeActiveTextEditor says "An Event which fires when the active editor has changed. Note that 
        // the event also fires when the active editor changes to undefined". From my own investigations I note that when the 
        // TextEditor is deselected (i.e. a webview IS selected) then the event.document.uri.toString() will also be undefined, 
        // where event is a TextEditor.  According to the API  "onDidChangeActiveTextEditor: Event<TextEditor | undefined>". 
        // This event will not fire when one webview is focused from another webview irregardless of which webviews these are.  
        // It will only fire when a TextEditor becomes focused from a webview, or a webview becomes focused from a TextEditor, or 
        // one TextEditor becomes focused from a different TextEditor.
        
        // To record the last record of this behaviour in a variable as currentActiveDocumentUriString is especially useful as it allows
        // us to fathom which TextEditor was last selected.  This may seem it is a duplication of information which is recorded 
        // within the variable as transientActivedocumentUriString, but it is not.  It is not because currentActiveDocumentUriString 
        // will retain state after the focus of the document whose information it records is lost, while 
        // transientActiveDocumentUriString will lose its state at this point.  Therefore transientActiveDocumentUriString 
        // gives us the flexibility to store the following, only when a transition of focus occurs from a webview to a 
        // TextEditor or from one TextEditor to another one, while the variable as currentActiveDocumentUriString will retain record of
        // the last TextEditor selected
      
        if (editor){ 
            // Here editor.document.uri will either return something or undefined
            webviewManager.transientActiveDocumentUriString = editor.document.uri.toString();
        } else {
            if (webviewManager.transientActiveDocumentUriString !== 'notAtAllATextEditor'){ 
                // editor was undefined, so if trans transientActiveDocumentUriString === 'notAtAllATextEditor', 
                // don't change transientActiveDocumentUriString, otherwise we set it to the value (undefined)
                // of what editor was
                webviewManager.transientActiveDocumentUriString = undefined;
            }
        }

        webviewManager.handlerEventListenerDisposable001Output = 'eventListenerDisposable001DidSetTransientActiveDocumentUriStringFirst';

        if (webviewManager.handlerOnDidChangeViewStateEventDataOfSplitWebview){
            // onDidChangeViewStateEventData has run first, that is not this particular handler, but the other one
            webviewManager.bothOfTheHandlersHaveBeenRunPrior(webviewManager.handlerOnDidChangeViewStateSavedObjectOfSplitWebview);
        }

    });
    
    const commandDisposable002 = vscode.commands.registerCommand('whisperedit.splitWebview', () => {

        let viewType: string = "whisperWebviewPanel";
     
        // Our initial intent is to obtain the primary webview. If it doesn't exist then we knwow that we have called
        // "whisperedit.splitWebview" when a webview for this particular currentActiveDocumentUriString doesn't
        // exist. In this case, we should send an information message to the user and return gracefully.
        // When "whisperedit.createOrShowWebview" was invoked, the primary webview register was guaranteed to have 
        // become set, at this stage, by the command as 
        //  webviewManager.primaryWebviewForDocument.set(webviewManager.currentActiveDocumentUriString, [uniqueViewTypeId, webviewPanel]);
        // within the webviewReady clause of .onDidReceiveMessage() of "whisperedit.createOrShowWebview".
        // However, the batton of which is the primary webview may have been passed on several times if the 
        // initial and successive stages as webviews that held this batton have become closed.  The logic for this 
        // is handled in .onDidDispose() of this very function as splitWebview. 

        // Here we are extracting the first item in the Set which is as the value of a key within our Map as documentWebviews
        let member: [string, vscode.WebviewPanel] | undefined;
                
        // Recall that transientActiveDocumentUriString is set by an eventListener from the activate function,
        // and hence will be defined if we are within a textEditor. transientActiveDocumentUriString will be 
        // set to whatever the textEditor document uri is, every time that the user selects into focus the textEditor 

        if (webviewManager.transientActiveDocumentUriString && webviewManager.transientActiveDocumentUriString !== 'notAtAllATextEditor'){ 
            // The user has previously focused upon the textEditor
            // There were 3 possibilities for transientActiveDocumentUriString:
            // 1. The uri value of a Text editor after the user has made the focus selection correctly, returned by onDidChangeActiveTextEditor
            // 2. undefined, returned by onDidChangeActiveTextEditor
            // 3. the string as "notAtAllATextEditor", returned by onDidChangeActiveTextEditor
            // We hereby are selecting number 1. only in our condition
            member = webviewManager.primaryWebviewForDocument.get(webviewManager.transientActiveDocumentUriString);
            } else { // !this.transientActiveDocumentUriString || this.transientActiveDocumentUriString === "notAtAllATextEditor"
            // The user has NOT previously focused upon the textEditor
            member = webviewManager.primaryWebviewForDocument.get(webviewManager.currentActiveDocumentUriString);
        }

        let IdFrom: string;
        let panelFrom: vscode.WebviewPanel;
        if (member){
            IdFrom = member[0];
            panelFrom = member[1];
        } else { 
            return; // There are no webviews at all stored with this key as either transientActiveDocumentUriString 
            // or currentActiveDocumentUriString within the Map as primaryWebviewForDocument. So this command as 
            // whisperedit.splitWebview must have been called either prior than the creation of the first webview,
            // or AFTER the destruction till its sole existence, because if the first webview has been closed prior 
            // than the invocation till "whisperedit.splitWebview" AND any other webviews should have existed, 
            // the batton would have been passed on to one of them. So we cease processing at this point by returning,
            // and this is the correct time to do so, prior than the invocation to webviewManager.splitWebview 
            // altering the makeup of the map as webviewManager.documentWebviews. Hereby, any member found within 
            // primaryWebviewForDocument CANNOT be the same webview as the one which shall be created if processing 
            // continues.
        }

        // We need this panel which was stored in the primaryWebviewForDocument Mapping for this 
        // textDocumentUriString in order to use it later, from which to populate the newly created webviewPanel.  

        // The batton in the primary webivew may have been passed on, if the user has subsequently closed a primary 
        // webview afterwards (the logic for this is handled in .onDidDispose).

        // Here is where processing continues, i.e. if the member WAS found in the above conditional

        let returnedFromSplitPanel: { WvIdTo: string, panelTo: vscode.WebviewPanel | undefined } | { abort: string } = 
                webviewManager.splitWebview(viewType, 'Webview', context);

        if ("abort" in returnedFromSplitPanel){
            if (returnedFromSplitPanel.abort === "aborted2") { 
            vscode.window.showInformationMessage('Cannot split webview unless you have a webview open and in focus'); 
            }
            return;
        } 

        const IdNew: string = returnedFromSplitPanel.WvIdTo;
        const panelNew: vscode.WebviewPanel | undefined = returnedFromSplitPanel.panelTo;

        if  (IdNew === "dummmy" || !panelNew){  // This condition is "unless we have both defined" 
            return;  // This return prevents us further utilizing splitWebview command within a TextEditor beyond this point
        }

        // Set up message listener BEFORE setting HTML.  The disposable will be pushed onto context.subscriptions.push()
        // and therefore will be automatically cleaned up.  Note that within the javascript run within the webview this 
        // particular eventListener is a wrapper around the other eventListeners.  This is perfectly fine as we are only 
        // calling the outer one the once.  We mirror this coding pattern by putting the all the inner onDidReceiveMessage 
        // within the function populateWebviewFromDOM attached to the webpanel arguments which are passed in as parameters.

        // We establish all the onDidReceiveMessage because we need to be able to handle the response from data sent 
        // prior than sending it. Its purpose is to initiate the receipt done to the html data from splurge from panelFrom.
        // Note that within the following we have panelFrom, not panelNew. 

        panelFrom.webview.onDidReceiveMessage( 
            message => {
                switch (message.type){
                    case 'anotherGottenWholeSplurgeFromDOM':
                    // We need to receive the whole splurge from the panelFrom
                    // Now it's safe to populate the DOM.  We are posting the message.data to panelNew
                    mySubtitlesPanel.populateWebviewFromDOM(message.data, message.undoStackContent, panelNew); 
                        break;
                    default:
                        break;
                }
            },
            undefined,
            context.subscriptions
        );

        panelNew.webview.onDidReceiveMessage( 
            message => {
                switch (message.type){
                    case 'webviewReady':
                        // We obtain the documentUriString for the bunch of grapes within which the present webviewPanel is found
                        let myCurrentKey: string | null;
                        myCurrentKey = webviewManager.findKeyByIdFromDocumentWebviews(IdNew, webviewManager.documentWebviews);
                
                        // We need to obtain the value as mainJsonDataRecord from the mapping as uriToJsonMapping with 
                        // the key as myCurrentKey
                        let mainJsonDataRecord = webviewManager.uriToJsonMapping.get(myCurrentKey);
                        
                        // This will have effect upon the present webviewPanel, i.e. all of them will be affected by it except
                        // the primary one.  This suits our needs as we will be firing the json record corresponding to the bunch 
                        // of grapes within which each webview is found
                        mySubtitlesPanel.populateWebviewFromJson(mainJsonDataRecord, panelNew);
                        break;
                    case 'updateText':
                        webviewManager.broadcastToOtherWebviews(message.id, message.segmentHTML, undefined, undefined, panelNew);
                        break;
                    case 'updateBlob':
                        webviewManager.broadcastToOtherWebviews(message.id, message.segmentHTML, message.mutationToReceivingUndoStack, message.objectToAddOptionallyToUndoStack, panelNew);
                        break;
                    case 'sendToWebviewView':
                        mySubtitlesWebviewViewProvider.updateExplorer(message.segmentHTML);
                        break;
                    default:
                        break;                                       
                };
                
            },
            undefined,
            context.subscriptions             
        );
        
        panelNew.webview.html = mySubtitlesPanel.getHtmlForWebview(panelNew.webview, fontSize);

        // Now, once the html skeleton has been loaded in to our new webview, and the 
        // JSON has also been loaded from the drive within it, we need to replace the contents of the 
        // splurge in the new webview by that of the old webview by (returning to) which this command was invoked.
        panelFrom.webview.postMessage({ getDataFromDOM: 'anotherGrabWholeSplurgeFromWebview' });
    });

    const commandDisposable003 = vscode.commands.registerCommand('whisperedit.triggerButtonClick', (args) => {
    // We want to invoke the commands as specified from package.json by the relevant webview only.  Each has a 
    // unique webviewId. We have access to the currently active webview which is stored within the array value 
    // of webviewManager.activeWebviewForDocument: Map<string | undefined, [ uniqueViewTypeId, webviewPanel ]> 
    // with the corresponding key as undefined

    // So let's get this active webview and issue it with the data of each command each time its associated 
    // keypress happens

        let theWebview: vscode.Webview;
        const activeId = webviewManager.currentlyActiveIdOfWebViewSelectedFromOnDidChangeViewState;
        const mykey = webviewManager.findKeyByIdFromDocumentWebviews(activeId, webviewManager.documentWebviews);
        let myValueArray;
        if (mykey){
            myValueArray = webviewManager.activeWebviewForDocument.get(mykey);
        }
        if (myValueArray){
            theWebview = myValueArray[1];    
            // A bound press has been pressed.  Send the command to the webview.
            theWebview.postMessage({ command: args.command });
        }
                
        // vscode.window.showInformationMessage(`triggerButtonClick executed with options ${args.command}`);

	});

    // Register the WebviewViewProvider.  This is for the subtitles menu option in the panel
    const webviewViewDisposable001 = vscode.window.registerWebviewViewProvider(SubtitlesWebviewViewProvider.viewType, mySubtitlesWebviewViewProvider);

    // And another one
    const webviewViewDisposable002 = vscode.window.registerWebviewViewProvider(ActivityWebviewViewProvider.viewType, myActivitybarWebviewviewProvider);   
    
    // Need these to escape the html characters from the webview when writing to the master json file
    const htmlEscapeCharMap: Record<string, string> = { "&nbsp;": " ", "&gt;": ">", "&amp;": "&", "`": "\`", "{": "\{", "}": "\}" };
    const regexHtmlEscape = new RegExp(Object.keys(htmlEscapeCharMap).join("|"), "g");

    const commandDisposable004 = vscode.commands.registerCommand('whisperedit.exportAllFormats', async () => {
        
        // Our goal here is to find the active webview for the document and to look up its corresponding documentUriString.
        // We will also be able to read the variable as webviewManager.currentActiveDocumentUriString, and then refer to this
        // variable no matter whichever corresponding webview is opened for this document
        
        // The variable as myValue is undefined before any webpanel is opened.  Thereafter (but before we refer to it) it 
        // keeps a record of the most recent active webviewpanel associated with a documentUriString, even if we 
        // (previously to reading it) go back to focus the Texteditor panel.  When the key is undefined we attain 
        // the precise webviewPanel which is active as its value
        
        // Obtain the ACTIVE webviewPanel
        let gottenArray: [string, vscode.Webview, vscode.WebviewPanel] | undefined;
        gottenArray = webviewManager.activeWebviewForDocument.get(webviewManager.currentActiveDocumentUriString);
        
        // We need to obtain ACTIVE uniqueViewTypeId.
        let uniqueViewTypeId: string;
        // We need to obtain the ACTIVE webview
        let webView: vscode.Webview | undefined;
        // We need also to obtain ACTIVE webViewPanel.
        let activeWebviewPanel: vscode.WebviewPanel;
        
        // We need to obtain the value as mainJsonDataRecord from the mapping as uriToJsonMapping with the key as 
        // myCurrentKey
        let mainJsonDataRecord;
        
        let myCurrentKey: string | null;
        
        if (gottenArray){
            uniqueViewTypeId = gottenArray[0];
            webView = gottenArray[1];
            activeWebviewPanel = gottenArray[2];
            myCurrentKey = webviewManager.findKeyByIdFromDocumentWebviews(uniqueViewTypeId, webviewManager.documentWebviews);
            mainJsonDataRecord = webviewManager.uriToJsonMapping.get(myCurrentKey);
        }

        // if (webviewManager.currentlyActiveWebViewSelectedFromOnDidChangeViewState){
        //     webView = webviewManager.currentlyActiveWebViewSelectedFromOnDidChangeViewState;
        // }
        
        // Now we will find the key corresponding with the uniqueViewTypeId within the mapping as 
        // webviewManager.documentWebviews with this id for the item within the set
        
        // Let's follow the breadcrumbs.  We have obtained the active webview, and have found its corresponding
        // documentUriString from webviewManager.documentWebviews
                
        // Now we need to update the content of mainJsonDataRecord accordingly from the webviewPanel. 
        // Note that we shall also modify the universal text property of the JSON object

        let universalTextField = "";
        let dynamicSplurge = "";

        // Here is where the main logic of our exportAllFormat commences
        if (webView && mainJsonDataRecord){
            // We need to set an eventListener as onDidReceiveMessage upon the webview.
            webView.onDidReceiveMessage( message => {
                switch (message.type) {
                    case 'gotWholeSplurgeFromDOM':

                        //vscode.window.showInformationMessage(`Got event from onDidReceiveMessage`);
                        dynamicSplurge = message.data;
        
                        let segments;
                        // Simple string manipulation.  segments is an array of dynamically altered copied DOM from webview
                        segments = dynamicSplurge.match(/<div contenteditable="true" class="segment" id="(\d+)">(.*?)<\/div>/g);
                        
                        if (segments) {
                            segments.forEach(segment => {
                                const regex = /<div contenteditable="true" class="segment" id="(\d+)">(.*?)<\/div>/;        
                                const result = segment.match(regex);
                                if (result){ // we have a segment of dynamically altered copied DOM from webview
                                    const [ idMatch, contentMatch ] = result.slice(1);  // The id and content of this segment of DOM from webview
                                    if (idMatch) { // Now we populate the mainJsonDataRecord with the dynamically updated stuff

                                        let myContentMatch = contentMatch.replace(regexHtmlEscape, match => htmlEscapeCharMap[match]);
                                        myContentMatch = myContentMatch.replace(/(\s+)(?:&lt;)+(\s+)/g, '$1<$2'); // for "some &lt; stuff"
                                        
                                        // Convert the likes of "'$lt;testCase>' or ' $lt;testCase >'", i.e. not in the middle of a word
                                        myContentMatch = myContentMatch.replace(/(?<!\w)&lt;(?!\/?(?:br|strong|em|u)\b)(\S)/gi, '\u003c\u200c$1');

                                        myContentMatch = myContentMatch.replace(/(?<=\S)&lt;(?!\?(?:br|strong|em|u)\b)/gi, '\u003c\u200c'); // for "some&lt;&lt;stuff" and for for "some&lt;&lt; stuff"

                                        // Now for "&lt;strong> something bold &lt;/strong>" by "<strong> something bold </strong>"
                                        // myContentMatch = myContentMatch.replace(/(?<!\w)&lt;(\/?(?:br|strong|em|u))\b>/g, '<$1>');


                                        if (contentMatch === ""){ // Here the content of the <div> is empty except for a \00A0 character
                                            myContentMatch = myContentMatch.concat(" ");
                                        }
                                        universalTextField = universalTextField.concat("", myContentMatch);
                                        mainJsonDataRecord.segments[idMatch].text = myContentMatch;
                                    }
                                }
                            });
                        }
                        mainJsonDataRecord.text = universalTextField;
        
                        // When the key is undefined we set the precise webviewPanel which is active as its value.
                        if (uniqueViewTypeId && myCurrentKey){
                            webviewManager.activeWebviewForDocument.set(myCurrentKey, [uniqueViewTypeId, webView, activeWebviewPanel]);    
                        }
        
                        // Now, first we write the data structure as modifiedJsonDataRecord to the disk.  In order to do this and to write to other 
                        // exported data outputs we will need the Uri as the path and the filename minus the extension part.  
                      
                        let extractedJsonUri;
                        if (myCurrentKey){
                            extractedJsonUri = vscode.Uri.parse(myCurrentKey);
                        }
                        
                        const extractedJsonPath = extractedJsonUri?.fsPath;
        
                        const basePath = extractedJsonPath?.replace(/\.[^/.]+$/, "");
        
                        const srtUri = vscode.Uri.file(`${basePath}.srt`); 
                        const vttUri = vscode.Uri.file(`${basePath}.vtt`);
                        const txtUri = vscode.Uri.file(`${basePath}.enriched.txt`);
                        const plainTxtUri = vscode.Uri.file(`${basePath}.plain.txt`); 
                        const dummyUri = vscode.Uri.file(`${basePath}.json`);
                        const htmlUri = vscode.Uri.file(`${basePath}.html`);
                        const tsvUri = vscode.Uri.file(`${basePath}.tsv`);
                        
                        const encoder = new TextEncoder();
        
                        // The following command is an accessor function which loads the data into the 
                        // instance of the class as WhisperFormatter.  
                        myWhisperFormatter.inputMainJsonDataRecord(mainJsonDataRecord);
                        
                        // I choose not to hide all my functionality with a cryptic to read helper function
                        // because I like to be able to see what is going on iteratively. 
        
                        // TSV
                        try {
                            const tsvFormatted = myWhisperFormatter.toTSV();
                            const data = encoder.encode(tsvFormatted);
                            vscode.workspace.fs.writeFile(tsvUri, data);
                            // console.log(`tsv file saved successfully to: ${tsvUri.fsPath}`);
                        } catch (error) {
                            console.error('Error saving tsv file:', error);
                            vscode.window.showErrorMessage(`Failed to save tsv file: ${error}`);
                        }


                        // SRT
                        try {
                            const srtFormatted = myWhisperFormatter.toSRT();
                            const data = encoder.encode(srtFormatted);
                            vscode.workspace.fs.writeFile(srtUri, data);
                            // console.log(`srt file saved successfully to: ${srtUri.fsPath}`);
                        } catch (error) {
                            console.error('Error saving srt file:', error);
                            vscode.window.showErrorMessage(`Failed to save srt file: ${error}`);
                        }
        
                        // VTT
                        try {
                            const vttFormatted = myWhisperFormatter.toVTT();
                            const data = encoder.encode(vttFormatted);
                            vscode.workspace.fs.writeFile(vttUri, data);
                            // console.log(`vtt file saved successfully to: ${vttUri.fsPath}`);
                        } catch (error) {
                            console.error('Error saving srt file:', error);
                            vscode.window.showErrorMessage(`Failed to save srt file: ${error}`);
                        }
        
                        // TXT -- Note that this will contain the html strong, italics and underline 
                        // tags for easy export of the html source to be imported into browsers or what 
                        // have you.  The presumption being that if the user should not want these tags 
                        // then he/she would not have used them in the first place. So we don't wish to 
                        // lose them.  To lose them would be a trivial case of using html.textContent on
                        // mainJsonDataRecord.text, which we will do also in the plain.txt file which is output.
                        try {
                            const data = encoder.encode(mainJsonDataRecord.text);
                            vscode.workspace.fs.writeFile(txtUri, data);
                            // console.log(`enriched txt file saved successfully to: ${txtUri.fsPath}`);
                        } catch (error) {
                            console.error('Error saving enriched text file:', error);
                            vscode.window.showErrorMessage(`Failed to save enriched text file: ${error}`);
                        }
        
                        // PLAIN.TXT
                        try {
                            const regexp = /<(strong|em|u)\b[^>]*>(.*?)<\/\1>/g;
                            const strippedText = mainJsonDataRecord.text.replace(regexp, (match: string, p1: string, p2: string): string => p2);
                            const data = encoder.encode(strippedText.replace(/<br\s*\/?>/gi, '\n'));
                            vscode.workspace.fs.writeFile(plainTxtUri, data);
                            // console.log(`plain text file saved successfully to: ${plainTxtUri.fsPath}`);
                        } catch (error) {
                            console.error('Error saving plain txt file:', error);
                            vscode.window.showErrorMessage(`Failed to save plain text file: ${error}`);
                        }
        
                        // JSON
                        try {
                            const jsonString = JSON.stringify(mainJsonDataRecord);
                            const data = encoder.encode(jsonString);
        
                            // Write the file
                            if (extractedJsonUri){
                                vscode.workspace.fs.writeFile(dummyUri, data);
                                // console.log(`JSON file saved successfully to: ${dummyUri.fsPath}`);
                            }
        
                        } catch (error) {
                            console.error('Error saving JSON file:', error);
                            vscode.window.showErrorMessage(`Failed to save JSON file: ${error}`);
                        }        
                        
                        // HTML
                        const UserWordTemplate = 'UserWordTemplate.html';
                        try {
                            // Create URI for the template file
                            const templateUri = vscode.Uri.joinPath(
                                context.extensionUri, 
                                'MSWordTemplate', 
                                UserWordTemplate
                            );
                            const htmlStringPromise = ( async () => {
                                try {
                                    // Read file using VS Code's file system API
                                    const fileData = await vscode.workspace.fs.readFile(templateUri);
                                    let htmlContent = Buffer.from(fileData).toString('utf8');
                                    const regex = new RegExp(`\\$\\{booglies\\}`, 'g');
                                    
                                    let myMainJsonDataRecord = mainJsonDataRecord.text.replace(/\u003c\u200c/g, '&lt;');
                                    myMainJsonDataRecord = myMainJsonDataRecord.replace(/(\s+)(?:<)+(\s+)/g, '$1&lt;$2'); // for "some < stuff"
                                    //const regex = new RegExp(`paragraph`, 'g');
                                    htmlContent = htmlContent.replace(regex, myMainJsonDataRecord);   
                                    // console.log('htmlContent is ', htmlContent);
                                    return htmlContent;
        
                                } catch (error){
                                    throw new Error(`Failed to load template: ${error}`);
                                }
                            })();
        
                            htmlStringPromise.then((htmlContent) => {
                                const data = encoder.encode(htmlContent);
                                vscode.workspace.fs.writeFile(htmlUri, data);
                                // console.log(`html file saved successfully to: ${htmlUri.fsPath}`);
                            })
                            .catch(error => {throw new Error(`Error within Promise htmlStringPromise ${error}`);});
        
                        } catch (error) {
                            console.error('Error saving html file:', error);
                            vscode.window.showErrorMessage(`Failed to save html file: ${error}`);
                        }
                }
            });      
            // Request splurge from the active webview.  This event is crucial.  It triggers the webview to send back to the 
            // extension the splurge data. I have put this after I have set up the listeners within the webview for the reply 
            // received.  Note that we still must have had ((webViewPanel  && mainJsonDataRecord) === true) to 
            // have had arrived here
            webView.postMessage({ getDataFromDOM: 'grabWholeSplurgeFromWebview' });

        } else {
            vscode.window.showInformationMessage('We require a webview panel to have been already opened before an Export to file');
        }

    });

    context.subscriptions.push(webviewManager, mySubtitlesPanel, commandDisposable001, 
        eventListenerDisposable001 ,commandDisposable002, commandDisposable003, 
       webviewViewDisposable001, webviewViewDisposable002, commandDisposable004);
    
}

export function deactivate() {
}

