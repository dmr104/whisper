import * as vscode from 'vscode';
import { SubtitlesPanel } from './subtitlesPanel';
import { SubtitlesWebviewViewProvider } from './subtitlesWebviewViewProvider';
import { WebviewManager, ReturnValue } from './webviewManager';
import { ActivityWebviewViewProvider } from './activitybarWebviewViewProvider';
import { WhisperFormatter } from './outputFileFormatter';

export function activate(context: vscode.ExtensionContext){
    const diagnostics = [
        `WhisperEdit activated`,
        `VS Code version: ${vscode.version}`,
        `Node.js version: ${process.version}`,
        `Node ABI: ${process.versions.modules}`,
        `Electron version: ${process.versions.electron ?? 'N/A'}`,
        `V8 version: ${process.versions.v8}`,
        `Executable: ${process.execPath}`,
        `Application root: ${vscode.env.appRoot}`,
        `Extension path: ${context.extensionPath}`,
        `Extension mode: ${context.extensionMode}`
    ].join('\n');

    void vscode.window.showInformationMessage(diagnostics);
    
    console.log('VS Code:', vscode.version);
    console.log('Node version:', process.version);
    console.log('Node ABI:', process.versions.modules);
    console.log('V8:', process.versions.v8);
    console.log('Electron:', process.versions.electron);
    console.log('Executable:', process.execPath);
    console.log('Arguments:', process.argv);
    console.log('Application root:', vscode.env.appRoot);
    // I hope this makes sense to the reader. I am cogitating in a Victorian dialect of English called Cumberland whereby 
    // the grammatical rules of this form of English are very different than that which is spoke today.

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
    
    // We declare the following variable in the enclosing scope in order to pass it from 
    // commandDisposable001 to commandDisposable005
    let presentActiveTextEditor: vscode.TextEditor | undefined;

    const commandDisposable001 = vscode.commands.registerCommand("whisperedit.createOrShowWebview", () => {
                                  // I M P O R T A N T ! ! ! ! 
        // We want that each each webview creation will only happen once.  Thereafter, we will 
        // run the command splitWebview if we want another webView by any TextDocument. This is a good 
        // user experience. If the user runs createOrShowWebview from an active webview, then 
        // we want this function to do nothing but display an info message to the user, 
        // as a webview is already being shown. If the user runs createOrShowWebview from a textEditor 
        // or other place that is not a webview, nor a textEditor with an open appropriate JSON file 
        // (outputted from OpenAI whisper), then we want this function to do nothing but display an info 
        // message to the user.

        // We have the following scenarios:
        // 1. The textEditor IS focused and DOES have a webview.  In this case we should SHOW the active webview
        // 2. The textEditor IS focused and does NOT have a webview. In this case we should proceed to create the webview 
        //    within this function, setting the valueAsArray with the same key as the currentActiveDocumentUriString by 
        //    the map as the variable as activeWebviewForDocument
        // 3. The TextEditor is NOT focused and DOES have a webview.  In this case it must be (or it is most probably)
        //    that we are focused within a webview. If so, then proceed by doing nothing as the focused webview is already 
        //    the active one for this document. If we are NOT focused within a TextEditor, and we are not focused within a
        //    webview, then do nothing, while gracefully informing the user that the user is required to first open a TextEditor 
        //    and focus within it prior than running this command.
        // 4. The textEditor is NOT focused, and DOES NOT have a webview. In this case, we need to do nothing, and gracefully 
        //    inform the user that the user is required to first open a TextEditor, and focus within it prior than running 
        //    this command.

        // We are also faced with the connundrum whereby if the user has open a texteditor and a bunch of webviews corresponding
        // to this textEditor, and then she closes the textEditor, although the webviews should carry on working, and it should 
        // be possible to split them, because the batton as the primary webview gets passed along the grapes whenever a primary 
        // webview becomes closed, what if the user issues the command as CreateOrSplitWebview when only the grapes without 
        // their root are opened? In this scenario we want the textEditor to reappear, becoming opened again.  
       
        // Our modus operandi is as follows.
        // Check whether panel already exists. If it does we SHOW it, not CREATE it.

        // WE ARE NOW WITHIN WEBVIEW PANEL SHOW!!!!!!

        let viewType: string = "whisperWebviewPanel";

        // This following will allow us to determine which TextEditor was the last one clicked on, 
        // or otherwise opened prior that having been clicked on.    
       
        presentActiveTextEditor = vscode.window.activeTextEditor;

        // Clicking on the TextEditor will bring it into focus, and the variable as
        // transientActiveDocumentUriString will be set by onDidChangeActiveTextEditor as a callback 
        // within the activate function from eventListenerDisposable001.  But what if this hasn't happened yet?

        // What if we are presently within the webview and have never clicked upon the corresponding TextEditor? 

        // The API for window.activeTextEditor says "The active editor is the one that currently has focus or, 
        // when none has focus, the one that has changed input most recently.". This is useful to our programming 
        // paradigm because we have the following scenarios:
        // 1. the textEditor is focused. In this case, the presentActiveTextEditor is set to the activeTextEditor
        // 2. the TextEditor is NOT focused.  In this case it may be (or it is most probably) that we are 
        //    focused within a webview.  But when invoked,  vscode.window.activeTextEditor will still be the same 
        //    than the value of the active editor that changed most recently, so when it is invoked, 
        //    presentActiveTextEditor will be set from the snapshot of what the activeTextEditor was last time it 
        //    was invoked.

        const presentActiveDocument: vscode.TextDocument | undefined = presentActiveTextEditor?.document;
        const presentActiveDocumentUriString: string | undefined = presentActiveDocument?.uri.toString();
        
        // This is to prevent an error appearing in the console if we initiate createOrShowWebview from 
        // within an srt file, a vtt file, or a text file, or some other file which is not a JSON file.
        //  If we have selected a non-TextEditor, e.g. a webviewPanel, then presentActiveDocumentUriString 
        // will be undefined and our registerCommand('createOrShowWebview') will return at this point. 
        if (presentActiveDocumentUriString && !(/\.json$/i.test(presentActiveDocumentUriString))) {
            vscode.window.showInformationMessage( 'You need to open a JSON file which is the output of openAI whisper, and focus within it (click it into focus), before you can open a webview by using this command as "whisperedit.createOrShowWebview"');
            return;
        }

        // The idea behind the following logic is that if no TextEditor has been opened, presentActiveDocumentUriString 
        // will be undefined, and thus currentActiveDocumentUriString will be at its default value as the empty string;  
        // but if one TextEditor has been opened previously, and a TextEditor is in focus when the extension starts, then 
        // we can use this presentActiveDocumentUriString.  It also filters out any createOrShowWebview command issued 
        // from any webview.  Brilliant!  Just what we need (seriously!) 
        
        // IMPORTANT USER EXPERIENCE!!!! Whenever the user is within even the primary webview panel, or might be 
        // within a secondary webview panel, or a tertiary or a 4th webpanel (basically a webview, and which is as other than the 
        // TextEditor panel) then rather than jumping Webview panels in a non-obvious way when the createOrShowWebviewPanel 
        // command is invoked, the UX will be much smoother where, upon a createOrShowWebpanel command after we already have 
        // a primary Webview panel, if nothing happens in these cases. There should not be any jumping around willy-nilly: the 
        // user experience should be a stable one, not a cryptic one.  To change the webview panel, the user shall use the 
        // mouse or a builtin command perhaps attached to a keybinding.

        // There will always be one primary webview only, associated with any particular currentActiveDocumentUriString 
        // unless it has been disposed.

        // There will always be one active webview only, associated with any particular currentActiveDocumentUriString 
        // unless it has been disposed.

        // There may be many webviews (grapes) associated with any particular currentActiveDocumentUriString (bunch) 
        // by the documentWebviews

        // The following hack is to cover a weird case which sets the webviewManager.aWebviewIsCurrentlyInFocus 
        // as false, even though a webview is presently in focus.  This covers a weird edge case whereby the 
        // user may, from a webview, close another webview and then invoke this command as createOrShowWebview,
        // without having clicked upon anything or entered any data in between.

        const activeValue = webviewManager.activeWebviewForDocument.get(webviewManager.currentActiveDocumentUriString);
        
        // The following is to cover the cases when the user has opened webviews, and then closed the 
        // textEditor and then closed the webviews, and the opened a JSON file into a textEditor.
        // In this scenerio 

        // Aristotle says, for a reasoned argument to be valid, it must be well-grounded and well-reasoned.  
        // The setting til the variables within the following UX logic means that the procedure is only valid 
        // if the setting til these variables is good, and this is the responsibility of the rest of our 
        // framework. The following UX filter logic is the well-reasoned part of the procedure.  I deduced 
        // the following via a truth table involving activeValue and aWebViewisCurrentlyInFocus, and then I added 
        // the extra variable as presentActiveTextEditor to strengthen one of the conditions.
        // The following is the UX filter logic 
        if ((!activeValue && webviewManager.aWebviewIsCurrentlyInFocus) || (activeValue && !webviewManager.aWebviewIsCurrentlyInFocus && !presentActiveTextEditor) || (activeValue && webviewManager.aWebviewIsCurrentlyInFocus)){ 
            webviewManager.aWebviewIsCurrentlyInFocus = true;
        } else {
            webviewManager.aWebviewIsCurrentlyInFocus = false;
        }

        if (!presentActiveDocumentUriString){
            if (!webviewManager.aWebviewIsCurrentlyInFocus){
                vscode.window.showInformationMessage('Cannot create a webview by the command "whisperedit.createOrShowWebview" as, first, you need to open a JSON output document from openai whisper, and then, secondly, making sure that you are already focussed in this textEditor, run this command "whisperedit.createOrShowWebview".');
                return;
            } else {
                vscode.window.showInformationMessage('You have already created an initial webview via the command "whisperedit.createOrShowWebview", and you currently a webview in focus. So in these circumstances this command does nothing except give you this message. Also, the command "whisperedit.createOrShowWebview" can only be invoked from a textEditor which has open, and in focus, the JSON output from OpenAI Whisper. There it will show you your primary webview, or create one if there are no webviews currently in existence.');
                return;
            } 
    
            // return in both cases: when we are calling from a webview, and when we are calling from a textEditor
            // This covers the cases as:
            // i). there was no json opened and this command was called upon an empty workspace
            // ii). we called this command upon a webview which had previously been opened by this same command as createOrShowWebview

        } else { // presentActiveDocumentUriString is defined
            // in this clause, if transientActiveDocumetnUriString is the value as 'notAtAllATextEditor' 
            // then we called this command from an empty workspace; but if, in this clause, 
            // transientActiveDocumentUriString is NOT the value as 'notAtAllATextEditor', then we 
            // called this command from a textEditor
            // In both cases we update the value of transientActiveDocumetnUriString, and that 
            // of currentActiveDocumentUriString
            webviewManager.transientActiveDocumentUriString = presentActiveDocumentUriString;
            webviewManager.currentActiveDocumentUriString = webviewManager.transientActiveDocumentUriString; 
            // This covers the cases as:
            // iii). there was no json opened and subsequently json was opened and this command was called
            // iv). there was json opened already and subsequent this command was called
            if (webviewManager.primaryWebviewForDocument.has(webviewManager.currentActiveDocumentUriString)){
                const arrayValue = webviewManager.primaryWebviewForDocument.get(webviewManager.currentActiveDocumentUriString);
                if (arrayValue){
                    arrayValue[1].reveal();
                }
                return;
            }
            // primaryWebviewForDocument: Map<string, [string, vscode.WebviewPanel]> = new Map();
        }

        // This should lead to a good user experience, as if the TextEditor is has not been clicked 
        // upon but is currently open at the point the extension starts or restarts, then the currentActiveDocumentUriString
        // will be the empty string. webviewManager.transientActiveDocumentUriString is a relic of a previous incarnation
        // of this software, but I keep it to allow for future expandability in case I ever want a distinction between our 
        // record of a particular clicked on editor at a historical moment in currentActiveDocumentUriString, and a more 
        // temporal value of the last clicked on editor in transientActiveDocumentUriString 

        // This conditional processing is effective because if vscode.window.activeTextEditor is undefined, because we are 
        // not focused within an active text editor, or if the pertaining file which had been opened and show when the extension 
        // started is NOT a json file, this processing occurs prior than the variable as transientActiveDocumentUriString being 
        // become set by eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor; and so, then, when 
        // presentActiveDocumentUriString is defined, the variables as transientActiveDocumentUriString and 
        // currentActiveDocumentUriString will be become updated from what these were within this scenario, 
        // whereby it may be this case that currentActiveDocumentUriString was previously being as its default value as the empty string

        // WE ARE NOW NOT ANY LONGER WITHIN WEBVIEW PANEL SHOW!!!!!!
        
        // THEREFORE WE ARE NOW WITHIN WEBVIEW PANEL CREATE!!!!!
     
        if (webviewManager.aWebviewIsCurrentlyInFocus){  
            // This is as true if we are focused within a non-TextEditor, such as a webview
            return;                       
            // This return terminates our command prior to even a SHOW (revealing to) of the webview within
        }   // WebviewManager class 
        
        const returnedValue: ReturnValue = webviewManager.createOrShowWebview(viewType, 'Webview', context);
        // ReturnValue = { uniqueViewTypeId: string, panel: vscode.WebviewPanel, newlyCreated: boolean }
        // The function createOrShowWebview returns a bare-bones webviewPanel, which is not containing any html skeleton 
        // or dynamic content, which is populated by DOM manipulation
        
        // Extract the boolean part of returnedValue to determine whether this is a shown webview or a newly created one
        const panelIsNewlyCreated: boolean = returnedValue.newlyCreated;

        if (!panelIsNewlyCreated){  // If the panel is not newly created, it existed already, and we have already SHOWN it.
            return;                 // Therefore do not proceed processing any further as we are not within a CREATE and 
        }                           // therefore do not wish to populate it


        // OTHERWISE WE ARE ON A CREATE, NOT A SHOW
        // Everything further that happens within this function predicates upon the fact that we are within 
        // the procedure of a webview CREATE here now, as SHOW has been eliminated from our possibilities.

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

                            // We must also set the primary webview for the document. Our goal is that only if a textDocument 
                            // was focused and a webview for it not currently being shown should the presentActiveDocument be not 
                            // undefined, and hence the primaryWebviewForDocument be set. 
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

        // So we should, by associating a bunch of a webviews with a SPECIFIC document, collate these and send information from 
        // one webview to all others in the Set when we need to broadcast individual segments from the DOM from one specific 
        // broadcaster to the others in another function, which will require that a record of which grapes (webviews) are on what 
        // bunch be kept.  
        
        // Remember that we are doing a webview CREATE, not a webview SHOW, so will need to perform the following procedures
        webviewManager.addValueToSetOfDocumentWebviews(webviewManager.currentActiveDocumentUriString, [uniqueViewTypeId, webviewPanel], webviewManager.documentWebviews);
        webviewManager.activeWebviewForDocument.set(webviewManager.currentActiveDocumentUriString, [uniqueViewTypeId, webviewPanel.webview, webviewPanel]);
                         
        // We must also ensure this panel sets handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C 
        // such that the user does not need to click within it in order to exportToAllFormats which would otherwise
        // rely upon webviewManager.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C 
        // being set by the .onDidChangeViewState
        const webview = webviewPanel.webview;
                    
        const webviewType = webviewPanel.viewType;
        // webviewPanel.active is true when, after having created webviews, we focus the activeTextEditor 
        // and invoke whisperedit.createOrShowWebview, or when we, after having created webviews, focus the 
        // activeTextEditor and then focus THIS particular webview, i.e. the one that got created here as the 
        // webview as 'panel' only, namely the first webview that got created.  This event now here also fires 
        // when this particular webview is initially created, hence when the focus moves attention from the 
        // textEditor to the created one. When it does so, the variable as 
        // webviewManager.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C is set once upon this 
        // particular webview we are creating via a createOrShowWebview.
        const theCurrentFocusOfThisParticularWebview = webviewPanel.active;
        const valueAsArray: [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel] = [webviewType, webview, webviewPanel];
        const webviewIsVisible = webviewPanel.visible;
        const foundKey = webviewManager.findKeyByIdFromDocumentWebviews(webviewType, webviewManager.documentWebviews);

        webviewManager.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C = {
            webviewType,
            theCurrentFocusOfThisParticularWebview,
            valueAsArray,
            webviewIsVisible,
            foundKey
        };
    });


    const commandDisposable005 = vscode.workspace.onDidCloseTextDocument(document => {
        if (presentActiveTextEditor?.document === document){

            // The document belonging to our stored editor has closed
            presentActiveTextEditor = undefined;

            // Additional code here.  Necessary for our User Experience
            webviewManager.aWebviewIsCurrentlyInFocus = false;

            // We need to reset the following variable in order to prevent a bug whereby 
            // when the TextEditor is reopened from a blank workspace, if this variable is still
            // retaining its old value then the wrapper to doProceed fires, causing doProceed to 
            // set erroneously the the belief that a webview is currently in focus, which is not the 
            // case at all
            webviewManager.eitherCreateOrShowWebviewOrSplitWebviewEventData = undefined;

            console.log("webviewManager.eitherCreateOrShowWebviewOrSplitWebviewEventData is ", webviewManager.eitherCreateOrShowWebviewOrSplitWebviewEventData);
        }
    });


    const eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor(editor => {
        if (webviewManager.ceaseFurtherProcessing) { 
            webviewManager.ceaseFurtherProcessing = false;
            webviewManager.handlerEventListenerDisposable001Output_A = undefined;    
            return; 
        }
        // The onDidChangeActiveTextEditor does indicate which current document is open.
        
        // The API of onDidChangeActiveTextEditor states: 
        // window.onDidChangeActiveTextEditor: Event<TextEditor | undefined>  

        // "An Event which fires when the active editor has changed. Note that the event also fires when 
        // the active editor changes to undefined". 
        
        // From my own investigations I note that when the 
        // TextEditor is deselected (i.e. a webview IS selected) then the event.document.uri.toString() will also be undefined, 
        // where event is a TextEditor.  According to the API  "onDidChangeActiveTextEditor: Event<TextEditor | undefined>". 
        // This event will not fire when one webview is focused from another webview irregardless of which webviews these are.  
        // It will only fire when a TextEditor becomes focused from a webview, or a webview becomes focused from a TextEditor, or 
        // one TextEditor becomes focused from a different TextEditor.
        
        // To record the last record of this behaviour when transientActiveDocumentUriString is neither the value as undefined nor 
        // as the value as is in a variable as 'notAtAllATextEditor' in the variable as currentActiveDocumentUriString is 
        // especially useful as it allows us to fathom which TextEditor was last selected at any time until another textEditor 
        // is clicked upon.  This may seem it is a duplication of information which is recorded 
        // within the variable as transientActivedocumentUriString, but it is not.  It is not because currentActiveDocumentUriString 
        // will retain state after the focus of the document whose information it records is lost, while 
        // transientActiveDocumentUriString will lose its state at this point.  Therefore transientActiveDocumentUriString 
        // gives us the flexibility to indicate state when a transition of focus occurs from a webview to a 
        // TextEditor (neither undefined nor 'notAtAllATextEditor'), or from one TextEditor to a webview (undefined), or 
        // from a TextEditor to another textEditor (neither undefined nor 'notAtAllATextEditor'), or from one webview 
        // to another webview (to undefined from 'notAtAllATextEditor'), while the variable as currentActiveDocumentUriString 
        // will retain record of the last TextEditor selected at any given time
        console.log ("the textEditor fired");

        // We need to set the currentActiveDocumentUriString in order to keep the variable as 
        // currentActiveDocumentUriString up to date with whether any textEditor has been 
        // re-selected into focus.  
        
        // By the logic of not being within webviewPanel.active, we are within the focus of a TextEditor, so we will
        // keep a record of this TextEditor's documentUri toString (which is recorded within 
        // transientActiveDocumentUriString) within the variable as currentActiveDocumentUriString.  As a 
        // defensive procedure, we check whether there is already an active text editor for this 
        // document prior.

        if (editor){ 
            // editor is true. This clause will fire if the textEditor WAS NOT already opened at the 
            // time when the extension started, AND then the textEditor became manually opened when an 
            // appropriate JSON file was opened, OR we have moved back the focus into this textEditor 
            // from a webview by clicking on this textEditor 
            webviewManager.transientActiveDocumentUriString = editor.document.uri.toString();
            // We need to set the currentActiveDocumentUriString in order to keep the variable as 
            // currentActiveDocumentUriString up to date. This is in order to keep a record of which 
            // root of the bunch of grapes had been most recently selected by the last textEditor the user
            // has visited, and we want the updating to this record as currentActiveDocumentUriString
            // to happen every time the user clicks upon a webview, bringing it into focus and making it the 
            // active one, after of course we have established factually that a textEditor has indeed been 
            // clicked upon by the user.
            webviewManager.currentActiveDocumentUriString = webviewManager.transientActiveDocumentUriString;
            webviewManager.aWebviewIsCurrentlyInFocus = false;
        } else { // editor is false
            // A textEditor was already open when this extension started, and we have issued the command
            // as createOrShowWebview, OR we have moved focus from a textEditor to a webview
            // vscode.window.showInformationMessage("Bingo jingo");
        }

        // The following is crucial state information within our race condition order delegation scheme
        webviewManager.handlerEventListenerDisposable001Output_A = 'eventListenerDisposable001DidSetTransientActiveDocumentUriStringFirst';

        // The following clause only runs if onDidChangeViewState has run first.  Otherwise it is 
        // bypassed, doing nothing if eventListenerDisposable001 happens to win the race 
        if (webviewManager.eitherCreateOrShowWebviewOrSplitWebviewEventData){
            // onDidChangeViewState has run first --- that is not this particular handler, but the other one
            webviewManager.attemptTheOnDidChangeViewStateLogic();
        }

    });
    
    const commandDisposable002 = vscode.commands.registerCommand('whisperedit.splitWebview', () => {

        // This following will allow us to decide whether we started the extension upon a blank workspace
        // If so, the following will be set as undefined
        const presentActiveTextEditor: vscode.TextEditor | undefined = vscode.window.activeTextEditor;

        const activeValue = webviewManager.activeWebviewForDocument.get(webviewManager.currentActiveDocumentUriString);

        // apply the following UX filter logic
        if ((!activeValue && webviewManager.aWebviewIsCurrentlyInFocus) || (activeValue && !webviewManager.aWebviewIsCurrentlyInFocus && !presentActiveTextEditor) || (activeValue && webviewManager.aWebviewIsCurrentlyInFocus)){
            webviewManager.aWebviewIsCurrentlyInFocus = true;
        } else {
            webviewManager.aWebviewIsCurrentlyInFocus = false;
        }

        if ((presentActiveTextEditor)){ 
            if (!webviewManager.aWebviewIsCurrentlyInFocus){
                if (!activeValue){
                    vscode.window.showInformationMessage('Cannot split a webview by the command "whisperedit.splitWebview" as, although you have opened a JSON file (hopefully an output JSON from Openai Whisper), you must first create a webview via the command "whisperedit.createOrShowWebview", and then, when such a webview is in focus, run this command "whisperedit.splitWebview".');
                } else { // activeValue is defined
                    vscode.window.showInformationMessage('You must currently have in focus a webview in order to use the command "whisperedit.splitWebview". You cannot invoke this command from a textEditor.');
                }
                return;
            }
        } else { // presentActiveTextEditor is not defined
            if (!webviewManager.aWebviewIsCurrentlyInFocus){
                vscode.window.showInformationMessage('Cannot split a webview by the command "whisperedit.splitWebview" as, first, you need to open a JSON output document from openai whisper, and then, secondly, create a webview via the command "whisperedit.createOrShowWebview", and then, thirdly, focus upon a webview (click into it), and then run this command "whisperedit.splitWebview".');
            } 
        } 
      
    

        let viewType: string = "whisperWebviewPanel";
     
        // Our initial intent is to obtain the primary webview. If it doesn't exist then we knwow that we have called
        // "whisperedit.splitWebview" when a webview for this particular currentActiveDocumentUriString doesn't
        // exist. In this case, we should send an information message to the user and return gracefully.
        // When "whisperedit.createOrShowWebview" was invoked, the primary webview register was guaranteed to have 
        // become set, at this stage, by the command as 
        // webviewManager.primaryWebviewForDocument.set(webviewManager.currentActiveDocumentUriString, [uniqueViewTypeId, webviewPanel]);
        // within the webviewReady clause of .onDidReceiveMessage() of "whisperedit.createOrShowWebview".
        // However, the batton of which is the primary webview may have been passed on several times if the 
        // initial and successive stages as webviews that held this batton have become closed.  The logic for this 
        // is handled in .onDidDispose() of this very function as splitWebview. 

        // Here we are extracting the first item in the Set which is as the value of a key within our Map as documentWebviews
        let member: [string, vscode.WebviewPanel] | undefined;
                
        // Recall that transientActiveDocumentUriString is set by an eventListener from the activate function,
        // and hence will be defined if we are within a textEditor. transientActiveDocumentUriString will be 
        // set to whatever the textEditor document uri is, every time that the user selects into focus the textEditor 
            
        // The user has NOT previously focused upon the textEditor
        member = webviewManager.primaryWebviewForDocument.get(webviewManager.currentActiveDocumentUriString);
        
        // Within the splitWebview function, transientActiveDocumentUriString is either defined or undefined.

        // Within the function as splitWebview, we use the following logic. If 
        // webviewManager.aWebviewIsCurrentlyInFocus is as the value as false then we are NOT within a 
        // webview, and so we must return at this point.  

        // Else, if webviewManager.aWebviewIsCurrentlyInFocus is true, then we are within a webview, and so we must firstly 
        // find the currently active webview by looking up the key of activeWebviewForDocument as either 
        // transientActiveDocumentUriString (if we are clicked upon the focus to a textEditor), or 
        // this.currentActiveDocumentUriString otherwise, if we are focused within a webview or some other unknown non-textEditor.

        // This active webview corresponds to document key (root) and a webview (individual grape) within documentWebviews. 
        // The key, which is the same string in both activeWebviewForDocument and in documentWebviews tells which entire 
        // bunch of grapes this active webview belongs to, and we need this information in order to split the Webview, 
        // else how do we know which bunch of grapes to put the newly created webview panel into?  If we had open, for 
        // example bunch1 associated with doc1, and bunch2 associated with doc2, and we click onto doc1, then a webview 
        // within bunch2, and split it; without this functionality of lookups the webview from bunch2 would gain a split from 
        // bunch1. We want the functionality as if the user has in focus an open texteditor of bunch2 (which has a least 
        // one open webview) and then issues the command as splitWebview, then the webview which has been recorded within 
        // activeWebview will become split ; and if the user has open a webview corresponding to the document root as doc1 
        // as the key, and then the user issues the command as splitWebivew, then we want the currently active webview to 
        // become split for the key as the root of the bunch of grapes as doca.  This would not be what we desire.  
        // I hope this makes sense. 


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

        let returnedFromSplitPanel: { WvIdTo: string, panelTo: vscode.WebviewPanel | undefined } = 
                webviewManager.splitWebview(viewType, 'Webview', context);

        const IdNew: string = returnedFromSplitPanel.WvIdTo;
        const panelNew: vscode.WebviewPanel | undefined = returnedFromSplitPanel.panelTo;

        if  (!panelNew){  // This condition is "unless we have both defined" 
            return;  // This return prevents us further utilizing splitWebview command within a TextEditor beyond this point
        }

        // The variable as transientActiveDocumentUriString be set during our eventListenerDisposable001 within the 
        // activate function. 
         
        // So we should, by associating a bunch of a webviews with a SPECIFIC document, collate these so that we may send 
        // information from one primary webview to all others in the Set which is by the bunch of grapes as 
        // webviewManager.documentWebviews when we need to broadcast individual segments from the DOM from this specific 
        // broadcaster to the others in another function, which will require that a record of which grapes (webviews) which be on 
        // what bunch (transDoc or currentDoc) be kept.  If transientActiveDocumentUriString has not become set yet beyond 
        // its default value as 'notAtAllATextEditor', when the user should have clicked upon this textEditor, then the 
        // conditional clause in the following will evaluate to be true.

        webviewManager.addValueToSetOfDocumentWebviews(webviewManager.currentActiveDocumentUriString, [IdNew, panelNew], webviewManager.documentWebviews);
        webviewManager.activeWebviewForDocument.set(webviewManager.currentActiveDocumentUriString, [IdNew, panelNew.webview, panelNew]);


        // We must ought to have set the activeWebviewForDocument to record the new activeWebviewPanel that has been created.  
        // This is done so that this active webview will have an association to be used later.  Recall that 
        // transientActiveDocumentUriString is set within the onDidChangeActiveTextEditor callback within 
        // eventListenerDisposable001 within the activate function, and will specifically record whether or not we are 
        // within a TextEditor. The API of onDidChangeActiveTextEditor says "An Event which fires when the active editor 
        // has changed. Note that the event also fires when the active editor changes to undefined". From my own investigations 
        // I note that when the TextEditor is deselected (i.e. a webview IS selected) then the 
        // event.document.uri.toString() will also be undefined, where event is a TextEditor.  
        // (According to the API "onDidChangeActiveTextEditor: Event<TextEditor | undefined>"). 
        // This event will not fire when one webview is focused from another webview irregardless of which 
        // webviews these are.  It will only fire when a TextEditor becomes focused from 
        // a webview (becoming an uri), or a webview becomes focused from a TextEditor (becoming the value as undefined), or 
        // when one TextEditor becomes focused from a different TextEditor (becoming an uri).
        
        // To record the last record of this behaviour in a variable as activeWebviewForDocument is especially useful as it allows us 
        // to fathom which TextEditor was last selected. We store this information in the variable as currentActiveDocumentUriString.  
        // This may seem it is a duplication of information which is recorded within the variable as transientActiveDocumentUriString, 
        // but it is not.  It is not because currentActiveDocumentUriString will retain state after the focus of the document whose 
        // information it records is lost, while transientActiveDocumentUriString will lose its state at this point. 

        // We now set up the message listener BEFORE setting HTML.  The disposable will be pushed onto context.subscriptions.push()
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

        // We must also ensure this panelNew sets handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C 
        // such that the user does not need to click within it in order to exportToAllFormats which would otherwise
        // rely upon webviewManager.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C 
        // being set by the .onDidChangeViewState
        const webview = panelNew.webview;
                    
        const webviewType = panelNew.viewType;
        // panelNew.active is true when, after having created the initial webview, we focus it 
        // and invoke whisperedit.splitWebview, or when we, after having created the initial webview, focus  
        // upon it and then focus THIS particular webview, i.e. the one that got created here as the 
        // webview as 'panelNew' only, namely the most recent webview that got created.  This event now here 
        // also fires when this particular webview is birthed via a splitWebview, hence when the focus moves 
        // attention from any previous webview to the now birthed one. When it does so, the variable as 
        // webviewManager.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C is set once
        // upon this particular webview we are birthing via a splitWebview.
        const theCurrentFocusOfThisParticularWebview = panelNew.active;
        const valueAsArray: [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel] = [webviewType, webview, panelNew];
        const webviewIsVisible = panelNew.visible;
        const foundKey = webviewManager.findKeyByIdFromDocumentWebviews(webviewType, webviewManager.documentWebviews);

        webviewManager.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C = {
            webviewType,
            theCurrentFocusOfThisParticularWebview,
            valueAsArray,
            webviewIsVisible,
            foundKey
        };
    });

    const commandDisposable003 = vscode.commands.registerCommand('whisperedit.triggerButtonClick', (args) => {
        // We want to invoke the commands as specified from package.json by the relevant webview only.  Each webview has a 
        // unique webviewId. We have access to the currently active webview which is stored within the array value of 
        // activeWebviewForDocument: Map<string, [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel]> 

        // So let's get this active webview and issue it with the data of each command each time its associated 
        // keypress happens

        // The intent of the following is that if a textEditor is in focus, we use the latest assignation of that which 
        // is to describe the key for this, which is the variable as transientActiveDocumentUriString; otherwise we use the 
        // variable as currentActiveDocumentUriString

        let valueAsArray;

        // activeWebviewForDocument: Map<string, [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel]>
        
        if (webviewManager.transientActiveDocumentUriString){
            valueAsArray = webviewManager.activeWebviewForDocument.get(webviewManager.transientActiveDocumentUriString);
        } else {
            valueAsArray = webviewManager.activeWebviewForDocument.get(webviewManager.currentActiveDocumentUriString);
        }
        
        let theWebViewType;
        let theWebview: vscode.Webview;
        if (valueAsArray){
            theWebViewType = valueAsArray[0];
            theWebview = valueAsArray[1];
            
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
        const myObject = webviewManager.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C;
        gottenArray = myObject.valueAsArray;
        // gottenArray = webviewManager.activeWebviewForDocument.get(webviewManager.currentActiveDocumentUriString);
        
        // We need to obtain the ACTIVE uniqueViewTypeId.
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
                                    const filename = myCurrentKey?.match(/[^\\/]+$/)?.[0];
                                    const htmlFilename = filename?.replace(/\.json$/i, ".html");
                                    const skellRegexp = new RegExp(`\\$\\{skellington\\}`, 'g');
                                    if (htmlFilename){
                                        htmlContent = htmlContent.replace(skellRegexp, htmlFilename);
                                    }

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
       webviewViewDisposable001, webviewViewDisposable002, commandDisposable004, commandDisposable005);
    
}

export function deactivate() {
}

