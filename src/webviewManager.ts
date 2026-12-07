import * as vscode from 'vscode';

export type ReturnValue = { uniqueViewTypeId: string, panel: vscode.WebviewPanel, newlyCreated: boolean } | { abort: string }

type myMap = Map<string, Set<[string, vscode.WebviewPanel]>>

export class WebviewManager implements vscode.Disposable {

    public handlerEventListenerDisposable001Output: string | undefined = undefined;
    public handlerOnDidChangeViewStateEventDataOfSplitWebview: vscode.WebviewPanelOnDidChangeViewStateEvent | undefined;
    public handlerOnDidChangeViewStateSavedObjectOfSplitWebview!: object;

    public bothOfTheHandlersHaveBeenRunPrior(inputObj: object){
        if (!this.handlerOnDidChangeViewStateEventDataOfSplitWebview){
            // The onDidChangeViewState has not already occurred
            return;
        }

        if (!this.handlerEventListenerDisposable001Output){
            // The EventListenerDisposable001 has not fired first
            return;
        }

        // Neither of the handlers has been run prior
        this.doProceedToRunTheLogicWithinOnDidChangeViewState(inputObj);

    }


    // The following variable is set within onDidChangeActiveEditor within eventListenerDisposable001 within activate function.
    // The purpose of this variable is to give us the ability to select which active webviewPanel is currently in focus, because
    // such functionality is missing from the vscode API.  We do this by finding whether the following variable is undefined.
    // If it is undefined then we get the value of key as undefined from within the activeWebviewForDocument mapping, and this 
    // value gives us our active webview Panel.  If it IS defined then we know that we are within the focus of NOT a webview, i.e.
    // most probably an active TextEditor tab
    public transientActiveDocumentUriString: string | undefined = 'notAtAllATextEditor';

    // The following variable keeps a record of the fact that a webviewPanel with this particular viewType (a unique ID) has 
    // been created, and is associated with potentially more other webviewPanels in an association with the TextDocument.

    // documentWebviews is Map < document.uri, Set of webviews > where the set consists of (item1, item2, ...) where
    // itemX is [idX, webViewPanelX] where X is a number such like 0001
    public documentWebviews: myMap = new Map();

    // We need to write a helper function which will search for a particular viewType ID within the documentWebviews 
    // structure when we know its webviewPanel
    private findIdByWebviewPanelFromDocumentWebviews(panel: vscode.WebviewPanel, documentWebviews: myMap ): string | null {
          for (const [key, webviewSet] of documentWebviews) {
            
            for (const [id, webviewPanel] of webviewSet) {
                if (webviewPanel === panel){
                    return id;
                }
            }
        }
        return null; 
    }

    // We need to write a helper function which will add a value to a particular Set within documentWebviews
    private addValueToSetOfDocumentWebviews(key: string, value: [string, vscode.WebviewPanel], myMapping: myMap){
        // Check whether the Map already has the key
        if (!myMapping.has(key)) {
            // If not, create a new Set for this key
            myMapping.set(key, new Set<[string, vscode.WebviewPanel]>());
        }
        
        // Retrieve the Set and add the new value
        const webviewSet = myMapping.get(key);
        webviewSet?.add(value); // Use optional chaining to add the value        
    }

    // We need to write a helper function which will delete a value from a particular Set within documentWebviews by its key.
    // Two arrays with the same content are considered different if they are not the same object in memory. So we must not simply 
    // delete this object by refering to its value as an Array within the Set within the Mapping of the argument for myMapping. 
    // The first entry of the array is unique so we can select by value, and find out its key, which is not unique. We compare 
    // the value of the item within this Array with the value stored within the corresponding argument to the parameter as myMapping
    private deleteValueFromSetOfDocumentWebviews(key: string, value: [string, vscode.WebviewPanel], myMapping: myMap){
        // Check if the Map has the key
        if (myMapping.has(key)) {
            const webviewSet = myMapping.get(key);
            
            // Use the delete method to remove the value
            if (webviewSet) {
            // Find the value to delete by checking the first element of each array
            for (const item of webviewSet) {
                if (item[0] === value[0]) {
                    // Delete the matching item
                    webviewSet.delete(item);
                    break; // Exit loop after deleting
                }
            }
            
                // Remove the Set from the Map if it's empty
                if (webviewSet.size === 0) {
                    myMapping.delete(key);
                }
            }
        }
    }

    // We need to write a helper function which will return the associated key from a particular Set within documentWebviews
    private findKeyByWebviewPanelFromDocumentWebviews(webviewPanel: vscode.WebviewPanel, myMapping: myMap): string | null {
        for (const [key, webviewSet] of myMapping) {
            for (const [id, panel] of webviewSet) {
                if (panel === webviewPanel) {
                    return key; // Return the key if the WebviewPanel matches
                }
            }
        }
        return null; // Return undefined if not found        
    }

    // We need to write a helper function which will return the associated key from a particular Set within documentWebviews
    public findKeyByIdFromDocumentWebviews(viewTypeId: string, myMapping: myMap): string | null {
        for (const [key, webviewSet] of myMapping) {
            for (const [id, panel] of webviewSet) {
                if (id === viewTypeId) {
                    return key; // Return the key if the WebviewPanel matches
                }
            }
        }
        return null; // Return undefined if not found        
    }    

    // The following is a map to track the primary WebviewPanel per document for speedy access referencing.
    // Map < document.uri.toString(), [uniqueViewTypeId, WebviewPanel] >  
    public primaryWebviewForDocument: Map<string, [string, vscode.WebviewPanel]> = new Map();

    // The following variable keeps a record of which was the lastly focused TextEditor.document
    public currentActiveDocumentUriString: string = "";
    public currentlyActiveIdOfWebViewSelectedFromOnDidChangeViewState: string = "";
 
    // The following variable is a mapping between the webviewManager.currentActiveDocumentUriString and the object which contains the 
    // actualJsonRecord stored in memory for this open TextEditor. We will have to set its value and its mapping whenever 
    // we createOrShowWebview.  We do this in commandDisposable001, and retrieve its value in commandDisposable004 and 
    // in commandDisposable002.    
    public uriToJsonMapping: Map<string | null, any> = new Map();

    // We need the following counter to create a unique ID (viewType) for each webview.
    private static webviewCounter: number = 1;

    public aWebviewIsCurrentlyInFocus: boolean = false;

    // The following keeps a direct association between the documentUriString and its last ACTIVE webviewPanel. It is as a 1:1 mapping, 
    // not a 1:many.  When the key is undefined we attain the precise webviewPanel which is active as its value.  This is good for 
    // us.  It allows us to select the active webview.  There was no other way to achieve this with the current API, I am afraid
    public activeWebviewForDocument: Map<string, [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel]> = new Map();
    
    public createOrShowWebview(viewType: string, title: string): ReturnValue {

        // Our modus operandi is as follows.
        // Check whether panel already exists. If it does we SHOW it, not CREATE it.  

        // { uniqueViewTypeId: 'dummy', panel: WebviewPanel, newlyCreated: boolean }, by which 
        // The returning till this object as ReturnValue will be indicating to registerCommand('createOrShowWebview') 
        // that we are doing a webview SHOW, not a CREATE, because a primary webview already exists for this documentUriString
        // as this.currentActiveDocumentUriString

        const existingPrimaryPanel = this.primaryWebviewForDocument.get(this.currentActiveDocumentUriString);
        // The value of this.currentActiveDocumentUriString predicates upon the fact that when the first webview was created
        // the value of the variable as this.currentActiveDocumentUriString was set to presentActiveDocumentUriString, which
        // was a vscode.window.activeTextEditor?.document.uri.toString()

        // We also need to grab the last recorded active webview from activeWebviewForDocument in order to reveal it.
        // This way when a user clicks away from any webview she will experience herself returning to the same webview she
        // left off from.  

        // There will always be one primary webview only associated with any particular currentActiveDocumentUriString
        // There will always be one active webview only associated with any particular currentActiveDocumentUriString
        // There may be many webviews (grapes) associated with any particular currentActiveDocumentUriString (bunch)
        
        let mypanel = this.activeWebviewForDocument.get(this.currentActiveDocumentUriString);
        let mywebviewPanel;
        if (mypanel){
            mywebviewPanel = mypanel[2];
        }

        if (existingPrimaryPanel && existingPrimaryPanel[1] && mywebviewPanel) { // WE ARE NOW HERE WITHIN WEBVIEW PANEL SHOW!!!!!!!!!!
            mywebviewPanel.reveal();
            return { uniqueViewTypeId: 'dummy', panel: existingPrimaryPanel[1], newlyCreated: false } ;  // Within Webview Panel SHOW
        }
        // WE ARE NOW NOT ANY LONGER WITHIN WEBVIEW PANEL SHOW!!!!!!
        // THEREFORE WE ARE NOW WITHIN WEBVIEW PANEL CREATE!!!!!
        // We now need to create a unique viewTypeId for the creation to the webview panel, which now ensues 

        // Reminder: we are NOW within WEBVIEW PANEL CREATE!!!!

        const formattedNumber = WebviewManager.webviewCounter.toString().padStart(4, '0');

        const uniqueViewTypeId = `${viewType}${formattedNumber}`; 

        // The panel doesn't already exist. Therefore we need to create it.  Remember that we are creating and returning 
        // a bare-bones webview along with the extra value 'newlyCreated:' (which is a boolean) upon which decisions will 
        // be made within the registering of our command within commandDisposable001

        let panel: vscode.WebviewPanel;
        panel = vscode.window.createWebviewPanel(
            uniqueViewTypeId,
            title,
            {preserveFocus: false, viewColumn: vscode.ViewColumn.One},
            {
                enableScripts: true,
                enableFindWidget: true,
                retainContextWhenHidden: true
            }
        );
        
        // increment the class counter for a unique viewType ID
        WebviewManager.webviewCounter++;

                                  // REMINDER: We are still within the WEBPANEL CREATE!! 

        if (this.currentActiveDocumentUriString){  // An active editor pertaining to a json file had been correctly opened prior to this point

            // Track the panel.  If we are not within a TextEditor then presumably we are within a webview and 
            // hence the panel is already tracked, and won't become re-tracked again because we will never reach 
            // here having returned at a SHOW instead 

            // myMap.set(key, value) adds a key-valur pair, or updates an existing one
            // Both activeWebviewForDocument and documentWebviews are Map objects
            this.addValueToSetOfDocumentWebviews(this.currentActiveDocumentUriString, [uniqueViewTypeId, panel], this.documentWebviews);
            // public activeWebviewForDocument: Map<string, [string, vscode.WebviewPanel["webview"]]>
            this.activeWebviewForDocument.set(this.currentActiveDocumentUriString, [uniqueViewTypeId, panel.webview, panel]);
            this.currentlyActiveIdOfWebViewSelectedFromOnDidChangeViewState = uniqueViewTypeId;  

        } else { // No active editor pertaining to a json file had been correctly opened prior to this point
            return { abort: "aborted" };
        }

        // We will now use webViewPanel.onDidChangeViewState which fires view state of a webview panel changes. 
        // The "view state" refers to:
        // Visibility - Whether the webview is currently visible to the user (User hides/shows the webview panel)
        // Active state - Whether the webview is the currently active editor (User switches between tabs)
        // Active state - Whether the webview is the currently focused editor (Webview gets focused or loses focus)

        // We are particularly interested in onDidChangeViewState because this will allow us to use the key as the variable as 
        // transientActiveDocumentUriString within activeWebviewForDocument mapping.  By doing this we will always have the key as
        // the variable as transientActiveDocumentUriString being of the value as undefined, associated with the value as an array
        // containing [uniqueViewTypeId, panel] within our mapping as activeWebviewForDocument 

        // Recall that transientActiveDocumentUriString is set by an eventListener within the activate function 
        // within eventListenerDisposable001 to undefined every time a non-TextEditor is clicked to become within focus.  This 
        // will be perfect for our needs as it allows us to keep a record of which webview editor is currently selected.  There 
        // was no other way to do this, I am afraid, with the current vscode API

        // const viewStateDisposable = panel.onDidChangeViewState((e: vscode.WebviewPanelOnDidChangeViewStateEvent) => {
        //     // This event here fires when the primary webview is split, hence the focus moves attention from the primary to the split one
        //     const webviewPanel = e.webviewPanel;
        //      if (this.transientActiveDocumentUriString){ // First time through transientActiveDocumentUriString is as undefined
        //             this.activeWebviewForDocument.set(this.transientActiveDocumentUriString, [uniqueViewTypeId, panel]);
        //         } else {
        //              this.activeWebviewForDocument.set(this.currentActiveDocumentUriString, [uniqueViewTypeId, panel]);
        //     }

        //     if (webviewPanel.active){ // This condition is true when, after having created webviews, we focus the activeTextEditor and invoke whisperedit.createOrShowWebview, or when we, after having created webviews, focus the activeTextEditor and then focus THIS particular webview, i.e. the one that got created here as the webview as 'panel' only, namely the first webview that got created.
               
        //     } else { 

        //         // We need also to set the currentActiveDocumentUriString (the purpose of which is to be extrapolated by the value of 
        //         // transientActiveDocumentUriString) in order to keep the variable as currentActiveDocumentUriString up to date with 
        //         // whether our primary webpanel has been re-selected into focus.  Note we need to do this also for the webpanel 
        //         // which is created by the function as splitWebview
    
        //         // By the logic of not being within webviewPanel.active, we are within the focus of a TextEditor, so we should
        //         // keep a record of this TextEditor's documentUri toString (which is recorded within 
        //         // transientActiveDocumentUriString) within the variable as currentActiveDocumentUriString.  As a 
        //         // defensive procedure we check whether there is already an active text editor for this 
        //         // document prior. If transientActiveDocumentUriString was undefined (i.e. a webview is selected to become 
        //         // within focus) then the currentActiveDocumentUriString won't change from what it was.

        //         if (this.transientActiveDocumentUriString){
        //             this.currentActiveDocumentUriString = this.transientActiveDocumentUriString;            
        //         }
    
        //         // This conditional processing is good because if currentActiveDocumentUriString is undefined, presumably because
        //         // if transientActiveDocumentUriString was undefined (i.e. a webview was selected to become within 
        //         // focus) prior that the variable as currentActiveDocumentUriString being become set by 
        //         // eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor , then the 
        //         // currentActiveDocumentUriString won't change from what it was. In this case 
        //         // webviewManager.currentActiveDocumentUriString = presentActiveDocumentUriString
                   // will have become set within the logic of 
                   // commandDisposable001 = vscode.commands.registerCommand("whisperedit.createOrShowWebview", ...)
                   // whereby if there were no presentActiveDocumentUriString then the commandDisposable001 would have 
                   // already returned.
    
        //         // The idea of setting currentActiveDocumentUriString outside of the scope of webview.active, within an else clause
        //         // (i.e. when webview.active === false) is to capture the event which corresponds to the transition between a 
        //         // webview to a TextEditor, and not that from a webview to a webview (webview.active === true), nor that from a 
        //         // TextEditor to a webview (webview.active === true).  It works, so no complaining            
        //     }
        // });

        // Handle disposal
        panel.onDidDispose(() => {
                // Clean up 
                //viewStateDisposable.dispose();

                // We have the webview. Need to find the key and the viewTypeId
                const foundKeyFromThePanel = this.findKeyByWebviewPanelFromDocumentWebviews(panel, this.documentWebviews);
                const foundViewTypeIdFromPanel = this.findIdByWebviewPanelFromDocumentWebviews(panel, this.documentWebviews);
                if (foundKeyFromThePanel && foundViewTypeIdFromPanel){
                    // clear documentWebViews
                    this.deleteValueFromSetOfDocumentWebviews(foundKeyFromThePanel, [foundViewTypeIdFromPanel, panel], this.documentWebviews);
                    // clear primaryWebviewForDocument
                    if (this.primaryWebviewForDocument.has(foundKeyFromThePanel)){ // if this panel which is now deleted from the documentWebviews WAS the primaryWebview for this uriKey
                        const value = this.primaryWebviewForDocument.get(foundKeyFromThePanel);
                        // Check whether this value exists
                            if (value) {
                                // If there are no other webviews open corresponding to this foundKeyFromThePanel then myFirstInnerArrayElement is not found
                                let innerSetItem: Set<[string, vscode.WebviewPanel]> | undefined = this.documentWebviews.get(foundKeyFromThePanel);
                                let myFirstInnerArrayElement = innerSetItem?.values().next().value;
                                if (!myFirstInnerArrayElement){ // So delete this uriKey from primaryWebviewForDocument
                                    this.primaryWebviewForDocument.delete(foundKeyFromThePanel); // This deletes the key-value pair   
                                } else { // Another webview exists corresponding to this uri key, so set the primaryWebviewforDocument to its first remaining set element 
                                    this.primaryWebviewForDocument.set(foundKeyFromThePanel, myFirstInnerArrayElement);
                                }     
                            }                  
                        }
                    }    
                }
            );
        
        // Set the currently active document. Our goal is the following. Only if TextDocument is focused 
        // and a webview for it does not currently exist should currentActiveDocumentUriString be set. Else the primary 
        // webview for it should be shown.

        // The API for window.activeTextEditor says "The active editor is the one that currently has focus or, 
        // when none has focus, the one that has changed input most recently.". This is useful to our programming 
        // paradigm because we have the following scenarios:
        // 1. the focused TextEditor does not have a webview. In this case the currentActiveDocumentUriString is set 
        //    to the activeTextEditor
        // 2. the focused TextEditor DOES have a webview.  In this case we have already SHOWN the webview and 
        //    thus never reach this point in the function createOrShowWebview
        // 3. the TextEditor is not focused.  In this case it must be (or it is most probably) that we are 
        //    focused within a webview.  Here the viewType ID of the webviewPanel will have been found 
        //    already, so we will have SHOWN this webviewPanel.webview already, and thus never reach this point in 
        //    the code of the createOrShowWebview function 

        // Here is where the magic happens.  The onDidChangeActiveTextEditor does indicate which current document is open.
        // The Api for 
        // window.onDidChangeActiveTextEditor: Event<TextEditor | undefined>  
        // states
        // "An Event which fires when the active editor has changed. Note that the event also fires when the active 
        // editor changes to undefined.""

  
            // We need to set the activeWebviewForDocument for it to be accessed outside of this function, namely when 
            // we are within splitWebview from activate within commandDisposable002, when we 
            // shall invoke
            // const value = this.activeWebviewForDocument.get(this.transientActiveDocumentUriString); 
            // where hopefully transientActiveDocumentUriString will be the same string that the currentActiveDocumentUriString
            // was in the setting to it here.  This will lead to a good user experience, as if the TextEditor is has not been clicked 
            // upon but is currently open at the point the extension starts or restarts, then the currentActiveDocumentUriString
            // will become the key stored in the mapping as activeWebviewForDocument, which key will hopefully have the same 
            // meaning as transientActiveDocumentUriString when transientActiveDocumentUriString is used later as the key 
            // in an activeWebviewForDocument.get(this.transientActiveDocumentUriString).  I hope this makes sense to the 
            // reader. 
        // If we were either 
        // 1. Within a webview, hence activeTextEditor === undefined, or 
        // 2. Not within a TextEditor, and so within a webviewPanel, hence activeTextEditor === undefined; 
        // then both scenarios/cases are the same, so we proceed within this function

        // Note that the following part about storing the key as undefined with the presently created panel is
        // especially important as it allows us to access the newly created panel before the user has clicked onto the
        // TextEditor associated with this panel.  Clicking on the TextEditor will bring it into focus and the variable as
        // transientActiveDocumentUriString will always be set by the onDidChangeActiveTextEditor as a callback 
        // within the activate function from eventListenerDisposable001.  But what if this hasn't happened yet?  
        // What if we are presently within the webview and have never clicked upon the corresponding TextEditor?  
        // We need a way to grab the unique viewTypeId of this active text editor in order to look it up its key within 
        // documentWebviews, and this will give us our correspondingly associated TextDocumentUriString if we are within 
        // the webview, not the TextEditor.  I wish the vscode API was more sophisticated, but it isn't, so this is what 
        // we will have to do  
        
        // Within the splitWebview function transientActiveDocumentUriString is either defined or undefined.  This is good 
        // because within activeWebviewForDocument we can have a key corresponding to it being defined and a key corresponding 
        // to it being undefined, both of which we set manually as the active webview, within this function as 
        // createOrShowWebview. Within the function as splitWebview we use the following logic.  If 
        // transientActiveDocumentUriString is defined (i.e. not undefined) we are NOT within a webview so we must return 
        // at this point.  Else transientActiveDocumentUriString is undefined, so we are within a webview, so we must firstly 
        // find the currently active webview which will hopefully always correspond to the key as undefined within 
        // activeWebviewForDocument; then we must take this active webview and look up its corresponding document key within 
        // documentWebviews. This key will allow us to decide which bunch of grapes this active webview belongs to.  We need 
        // this information in order to split the Webview, else how do we know which bunch of grapes to put the newly created 
        // webview panel into?  If we had open, for example bunch1 associated with doc1, and bunch2 associated with doc2, and 
        // we click onto doc1, then a webview within bunch2, and split it; without this functionality of lookups the webview 
        // from bunch2 would gain a split from bunch1.  This would not be what we desire.  I hope this makes sense

        // we need the existence of this value corresponding to the key as undefined to act like a Boolean within the function as splitWebview. 

        // this.activeWebviewForDocument.set(undefined, [uniqueViewTypeId, panel]); 
        
        return { uniqueViewTypeId: uniqueViewTypeId, panel: panel, newlyCreated: true };
    }


    // We need the following function within the event Handler of splitWebview as panelNew.onDidChangeViewState
    public doProceedToRunTheLogicWithinOnDidChangeViewState(inputObj: any ): any {
        const { webviewType, 
                thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus,
                valueAsArray,
                webviewIsVisible,
                foundKey
            } = inputObj;
            
    };




    public splitWebview(viewType: string, title: string, context: vscode.ExtensionContext): { WvIdTo: string, panelTo: vscode.WebviewPanel | undefined } | { abort: string } {
        // To indicate to the calling function that we wish the calling function to return unless we are within a webview,
        // we return the following to it.
        if (!this.aWebviewIsCurrentlyInFocus) {  // We are NOT within a Webview. We need to have a webview open and in focus to proceed
            return { abort: "aborted2" };
        } 
            
        // Make sure that the viewType ID is unique by using the same counter as within createOrShowWebview
        const formattedNumber = WebviewManager.webviewCounter.toString().padStart(4, '0');
       
        const uniqueViewTypeId = `${viewType}${formattedNumber}`;         

        // panelNew to be cleaned up within public dispose() and also upon panel.onDidDispose. 
        let panelNew: vscode.WebviewPanel = vscode.window.createWebviewPanel(
            uniqueViewTypeId,
            title,
            {preserveFocus: false, viewColumn: vscode.ViewColumn.One},
            {
                enableScripts: true,
                enableFindWidget: true,
                retainContextWhenHidden: true
            }
        );

        // increment the class counter for a unique viewType ID
        WebviewManager.webviewCounter++;        
        
        // The variable as transientActiveDocumentUriString was set during our eventListenerDisposable001 within the 
        // activate function, whereby webviewManager.aWebviewIsCurrentlyInFocus = false is set as well. 
         
        // So we should, by associating a bunch of a webviews with a SPECIFIC document, collate these and send information from 
        // one webview to all others in the Set when we need to broadcast individual segments from the DOM from one specific 
        // broadcaster to the others in another function, which will require that this information should have been stored 

        // if transientActiveDocumentUriString has not become 
        // set yet beyond its default value as 'notAtAllATextEditor', by the user having clicked upon this textEditor then 
        // the former conditional clause will evaluate to be true.

        if (this.transientActiveDocumentUriString && this.transientActiveDocumentUriString !== 'notAtAllATextEditor'){
            this.addValueToSetOfDocumentWebviews(this.transientActiveDocumentUriString, [uniqueViewTypeId, panelNew], this.documentWebviews);
        } else { // !this.transientActiveDocumentUriString || this.transientActiveDocumentUriString === 'notAtAllATextEditor'
            this.addValueToSetOfDocumentWebviews(this.currentActiveDocumentUriString, [uniqueViewTypeId, panelNew], this.documentWebviews);
        }

        if (this.transientActiveDocumentUriString && this.transientActiveDocumentUriString !== "notAtAllATextEditor"){
                // There were 3 possibilities for transientActiveDocumentUriString:
                // 1. The uri value of a Text editor after the user has made the selection of focus correctly, returned by onDidChangeActiveTextEditor
                // 2. undefined, returned by onDidChangeActiveTextEditor
                // 3. the string as "notAtAllATextEditor", returned by onDidChangeActiveTextEditor
                // We hereby are selecting number 1. only in our condition
                
                this.activeWebviewForDocument.set(this.transientActiveDocumentUriString, [uniqueViewTypeId, panelNew.webview, panelNew]);
            } else { // !this.transientActiveDocumentUriString || this.transientActiveDocumentUriString === "notAtAllATextEditor"
                this.activeWebviewForDocument.set(this.currentActiveDocumentUriString, [uniqueViewTypeId, panelNew.webview, panelNew]);
        }

        // The following is needed in 
        // commandDisposable003 = vscode.commands.registerCommand('whisperedit.triggerButtonClick()')
        this.currentlyActiveIdOfWebViewSelectedFromOnDidChangeViewState = uniqueViewTypeId;

        // We must also set the global record of the fact that a webview has come into focus, albeit a new one
        // this.aWebviewIsCurrentlyInFocus = true;

        // We must set the activeWebviewForDocument to record the new activeWebviewPanel that has been created.  This is done 
        // so that this active webview will have an association to be used later.  Recall that transientActiveDocumentUriString 
        // is set within the onDidChangeActiveTextEditor callback within eventListenerDisposable001 within the activate function, 
        // and so will specifically mirror whether or not we are within a TextEditor. The API of onDidChangeACtiveTextEditor says 
        // "An Event which fires when the active editor has changed. Note that the event also fires when the active editor changes 
        // to undefined". From my own investigations I note that when the TextEditor is deselected (i.e. a webview IS selected) 
        // then the event.document.uri.toString() will also be undefined, where event is a TextEditor.  (According to the API 
        // "onDidChangeActiveTextEditor: Event<TextEditor | undefined>"). This event will not fire when one webview is focused from 
        // another webview irregardless of which webviews these are.  It will only fire when a TextEditor becomes focused from 
        // a webview, or a webview becomes focused from a TextEditor (becoming the value as undefined), or when one TextEditor 
        // becomes focused from a different TextEditor.
        
        // To record the last record of this behaviour in a variable as activeWebviewForDocument is especially useful as it allows us 
        // to fathom which TextEditor was last selected. We store this information in the variable as currentActiveDocumentUriString.  
        // This may seem it is a duplication of information which is recorded within the variable as transientActiveDocumentUriString, 
        // but it is not.  It is not because currentActiveDocumentUriString will retain state after the focus of the document whose 
        // information it records is lost, while transientActiveDocumentUriString will lose its state at this point. 
        // Therefore transientActiveDocumentUriString gives us the flexibility to store only the following only when a 
        // transition of focus occurs from a webview to a TextEditor, or from one TextEditor to another 
        // one, within the variable as the mapping as activeWebviewForDocument. Recall that we are currently within the function
        // splitWebview.

        // We DO want to record the webview with the key as undefined into the variable mapping as activeWebviewForDocument
        // if and when the variable as transientActiveDocumentUriString has the meaning as undefined, which it will be at this point else we would have returned earlier within this function


        // We can set a disposable onDidChangeViewState upon the webviewPanel panelNew
        panelNew.onDidChangeViewState(async (e: vscode.WebviewPanelOnDidChangeViewStateEvent) => {
            const webviewPanel = e.webviewPanel;
            const webview = webviewPanel.webview;
            
            const webviewType = webviewPanel.viewType;
            const thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus = webviewPanel.active;
            const valueAsArray: [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel] = [webviewType, webview, webviewPanel];
            const webviewIsVisible = webviewPanel.visible;
            const foundKey = this.findKeyByIdFromDocumentWebviews(webviewType, this.documentWebviews);

            this.handlerOnDidChangeViewStateSavedObjectOfSplitWebview = {
                webviewType,
                thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus,
                valueAsArray,
                webviewIsVisible,
                foundKey
            };

            // Because this event handler runs both upon the webview which was birthed by a splitWebview we are deselecting focus from, arriving at another webview which was birthed by a splitWebview we are selecting focus to, we need a way to select which webview is the newer one. The test as webviewPanel.active is useful, as it will tell us when this particular target webview became refocused, either from a non-webview, or from the webview which was birthed by whisperedit.createOrShowWebview, or from a webview which was birthed by whisperedit.splitWebview
            
            if (thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus){
                // This condition is true when: 
                // 1. We move from a webview which was birthed by a splitWebview arriving at another webview which was birthed by a splitWebview, I.E. WHEN WE ARE RETURNING FOCUS TO THIS PARTICULAR WEBVIEW
                // 2. After having created webviews, we focus the activeTextEditor and invoke whisperedit.splitWebview, I.E. WHEN WE ARE RETURNING FOCUS TO THIS PARTICULAR WEBVIEW
                // 3. When we shirt focus from a webview which had previously been birthed by a splitwebview to another webview which has been previously birthed by a splitwebview, I.E. WHEN WE ARE RETURNING FOCUS TO THIS PARTICULAR WEBVIEW
                // 4. When we change the focus from a TextEditor to a webview which had previously been birthed by a splitwebview, namely NOT the first webview that got created. I.E. WHEN WE ARE RETURNING FOCUS TO THIS PARTICULAR WEBVIEW
                
                
                // By the following, note that if the user has selected into focus a textEditor, by eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor() the variable as transientActiveDocumentUriString should be set to whatever textEditor the user has selected when this particular condition as thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus did evaluate to false. We are now returning to the focus of a webview which had previously been birthed by a the function as splitWebview, so to avoid a race condition between eventListenerDisposable001 and this present .onDidChangeViewState, we update currentActiveDocumentUriString only when we are returning the focus to a particular webview birthed by splitWebview previously.

                

                if (this.transientActiveDocumentUriString && this.transientActiveDocumentUriString !== "notAtAllATextEditor"){
                    // There were 3 possibilities for transientActiveDocumentUriString:
                    // 1. The uri value of a Text editor after the user has made the selection of focus correctly, returned by onDidChangeActiveTextEditor
                    // 2. undefined, returned by onDidChangeActiveTextEditor
                    // 3. the string as "notAtAllATextEditor", returned by onDidChangeActiveTextEditor
                    // We hereby are selecting number 1. only in our condition
                    
                    // We have here that, in this inner condition, the eventualities that either: 
                    // a), a textEditor now becomes focused from a webview, and the uri of this now focussed textEditor is transientActiveDocumentUriString
                    // b), a textEditor has previously become focused from a webview, and the uri of this last focussed textEditor is transientActiveDocumentUriString
                    // c), that one TextEditor now becomes focused from a different TextEditor, and the uri of this now focussed textEditor is transientActiveDocumentUriString.
                    // d), that one TextEditor has previously become focused from a different TextEditor, and the uri of this last focussed textEditor is transientActiveDocumentUriString.
                    
                    // As from thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus === true, which is the case 
                    // logically if we should have arrived here, we can eliminate cases a), and c), so that leaves us safe in the 
                    // logical knowledge that here WE HAVE THE POSSIBILITY OF b) or d) corresponding with this condition. Here, 
                    // we have the eventuality that 
                    // **********   THE USER HAS PREVIOUSLY MOVED FOCUS TO A TEXTEDITOR, AND NOW FROM WHATEVER ROUTE 
                    // IS RETURNING THE FOCUS TO THIS PARTICULAR WEBVIEW, ************

                    // As we are leaving this particular webview, and may be arriving at a non-webview, we must tell 
                    // the rest of the backend that a webview is now active.  
                    // NOTE THAT WE LEFT FROM ANOTHER WEBVIEW WE DID DEACTIVATE THIS VARIABLE PRIOR, when
                    // thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus === false

                    // We tell the rest of the backend that a webview is active.
                    this.aWebviewIsCurrentlyInFocus = webviewIsVisible; // This should be as true at this stage

                    // The following is needed in 
                    // commandDisposable003 = vscode.commands.registerCommand('whisperedit.triggerButtonClick()
                    this.currentlyActiveIdOfWebViewSelectedFromOnDidChangeViewState = webviewType; 
                    
                    if (foundKey){
                        this.activeWebviewForDocument.set(foundKey, valueAsArray);
                    } else {
                        vscode.window.showErrorMessage("the key corresponding to the name of this webview cannot be found within the Map as documentWebviews when thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus equalled :", 'true');
                    }

                    // We need to set the currentActiveDocumentUriString in order to keep the variable as 
                    // currentActiveDocumentUriString up to date. This is in order to keep a record of which 
                    // root of the bunch of grapes had been most recently selected by the last textEditor the user
                    // has visited, and we want the updating to this record as currentActiveDocumentUriString
                    // to happen every time the user clicks upon a webview, bringing it into focus and making it the 
                    // active one, after of course we have established factually that a textEditor has indeed been 
                    // clicked upon by the user. Note that we will need to do this also for the webpanel which is 
                    // created by the function as createOrShowWebview
                    this.currentActiveDocumentUriString = this.transientActiveDocumentUriString;

                } else { // !this.transientActiveDocumentUriString || this.transientActiveDocumentUriString === "notAtAllATextEditor"
                    
                    // If the event within eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor() SHOULD HAVE fired 
                    // returning the value as undefined to the variable as transientActiveDocumentUriString, triggering this clause, 
                    // then we know that here, we have the eventuality that 
                    // **********   THE USER HAS NEVER MOVED PREVIOUSLY HER FOCUS TO A TEXTEDITOR, AND NOW FROM WHATEVER 
                    // ROUTE IS RETURNING THE FOCUS TO THIS PARTICULAR WEBVIEW ************

                    console.log (this.transientActiveDocumentUriString);

                }

            } else { // thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus === false
                // This clause is invoked when:
                // 1. We split a webview upon a webview which had been previously birthed by a splitWebview, i.e. when we are leaving the previous webview. NOTE THAT THIS CONDITION ONLY RUNS ONCE IN THIS CASE, I.E. IT ONLY RUNS UPON THE WEBVIEW WE ARE LEAVING, AND NOT ADDITIONALLY THE ONE WHICH IS BEING BIRTHED 
                // 2. After having opened numerous splitWebviews, we shift focus from this particular webview to the webview which was birthed by createOrShow, I.E. WHEN WE ARE SHIFTING THE FOCUS FROM THIS PARTICULAR WEBVIEW 
                // 3. After having opened numerous splitWebviews, we we shift focus to upon a TextEditor from a webview which had been previously birthed by a splitWebview, I.E. WHEN WE ARE SHIFTING THE FOCUS FROM THIS PARTICULAR WEBVIEW
                // 4. After having opened numerous splitWebviews, we shift focus from this particular webview to another webview which had been birthed by a splitWebview, I.E. WHEN WE ARE SHIFTING THE FOCUS FROM THIS PARTICULAR WEBVIEW

                // The idea of NOT setting currentActiveDocumentUriString outside of the scope of 
                // thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus === false, is that
                // we must here avoid the race condition of the capturing to the event which corresponds to the 
                // transition of user focus from a webview to a TextEditor, whereby we have in operation two eventListeners
                // which are capturing the same transition in a race with each other.  WE NEED TO HAVE GUARANTEED THAT 
                // eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor WILL HAVE SET 
                // transientActiveDocumentUriString prior than us using this variable within the present eventListener 
                // as panelNew.onDidChangeViewState.  Within this particular invocation to this clause, we are would be 
                // racing in possibility number 3, which is why we shall protect ourselves from this by NEVER putting 
                // this.currentActiveDocumentUriString = this.transientActiveDocumentUriString when 
                // thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus === false.

                if (this.transientActiveDocumentUriString && this.transientActiveDocumentUriString !== "notAtAllATextEditor"){
                    // There were 3 possibilities for transientActiveDocumentUriString:
                    // 1. The uri value of a Text editor after the user has made the selection of focus correctly, returned by onDidChangeActiveTextEditor
                    // 2. undefined, returned by onDidChangeActiveTextEditor
                    // 3. the string as "notAtAllATextEditor", returned by onDidChangeActiveTextEditor
                    // We hereby are selecting number 1. only in our condition
                    
                    // We have here that, in this inner condition, the eventualities that either: 
                    // a), a textEditor now becomes focused from a webview, and the uri of this now focussed textEditor is transientActiveDocumentUriString, and we are now currently the moving focus to become lost to the textEditor, from a webview which had been birthed by splitWebview
                    // b), a textEditor has previously become focused from a webview, and the uri of this last focussed textEditor is transientActiveDocumentUriString, and we are now currently the moving focus to become lost from a webview which had been birthed by splitWebview
                    // c), that one TextEditor now becomes focused from a different TextEditor, and the uri of this now focussed textEditor is transientActiveDocumentUriString. In this case no focus to becomes lost from a webview which had been birthed by splitWebview, because no webview is involved

                    // As from thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus === false, which is the case 
                    // logically if we should have arrived here, cases a), b), ARE POSSIBLE so that leaves us safe in the 
                    // knowledge that here WE HAVE THESE POSSIBLE CONDITIONS within this clause, when the active webview 
                    // which was birthed by a splitwebview becomes left from.

                    // WE WANT a) in order to set aWebviewIsCurrentlyInFocus to be false in this eventuality.  
                    // This be a problem logically, because our eventListenerDisposable001 returns 
                    // transientActiveDocumentUriString, after having set it to the value as textEditorUri when 
                    // the focus of the textEditor becomes selected from a non-textEditor, and when the 
                    // focus of the textEditor becomes selected from a textEditor. So, in both scenarios, this value of 
                    // transientActiveDocumentUriString CAN arrive here within this clause. However, we want a test which 
                    // can eliminate option b), and this is a logical merry dance.  
                    
                    // In such circumstances as a), 
                    // this.currentActiveDocumentUriString !== this.transientActiveDocumentUriString,
                    // as due to our desire to avoid a race condition between event listeners, this does not 
                    // the setting to the value of currentActiveDocumentUriString from the value of 
                    // transientActiveDocumentUriString does not happen yet.

                    // while in such circumstance as b),
                    // this.currentActiveDocumentUriString === this.transientActiveDocumentUriString, 
                    // if we have moved back into a webview, because this has happened when we moved back.

                    // In both such circumstances as a) and b), we are currently focused within a webview, 
                    // in order to be leaving it, and therefore, as  
                    // aWebviewIsCurrentlyInFocus === true, this variable as 
                    // aWebviewIsCurrentlyInFocus cannot be used in a test.

                    // So, finally, in order to tell the rest of the backend that there is no longer any webview 
                    // active, when we are leaving to the focus of a webview, we must apply the following filter
                    // logic, (NOTE THAT THIS VARIABLE as aWebviewIsCurrentlyInFocus WILL STILL BECOME ACTIVATED 
                    // AGAIN WHEN A WEBVIEW BECOMES BACK INTO FOCUS):

                    if (this.currentActiveDocumentUriString !== this.transientActiveDocumentUriString){
                        this.aWebviewIsCurrentlyInFocus = webviewIsVisible; // This should be as false at this stage
                    }

                    // Note also that although we need to set the currentActiveDocumentUriString in order to keep 
                    // the variable as currentActiveDocumentUriString up to date, we do not do so here within this
                    // particular clause because doing so would cause a potential race condition as to whether the 
                    // variable as transientActiveDocumentUriString had been updated yet by 
                    // eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor().

                    // Note that we will need to do follow the same logic also for the webpanel which is created 
                    // by the function as createOrShowWebview
                
                } else { // !this.transientActiveDocumentUriString || this.transientActiveDocumentUriString === "notAtAllATextEditor"
                    // Here, we have the eventualities that either:

                    // 1.) **********   THE USER HAS NEVER MOVED PREVIOUSLY HER FOCUS TO ANY TEXTEDITOR, AND NOW FROM WHATEVER 
                    // ROUTE IS REMOVING THE FOCUS FROM THIS PARTICULAR WEBVIEW ************, 

                    // 2.) splitWebview has been invoked upon an untouched createOrShowWebview webview, and a webview has been opened 
                    // subsequently from that webview which had been birthed by a splitWebview which had been birthed 
                    // from a createOrShowWebview, without the user having changed the focus in any way

                    // This is in accordance with thisParticularWebviewHasSuddenlyBecomePutInFocusFromBeingNotInFocus === false,

                    // Therefore to have reached this clause, 
                    // the event within eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor() SHOULD NOT 
                    // HAVE fired returning as the value other than undefined to the variable as transientActiveDocumentUriString. 
                    // It MAY HAVE fired returning the value as undefined to the variable as transientActiveDocumentUriString.

                    // Also within this clause, if the user has NEVER changed the focus of the active webview, then 
                    // this.transientActiveDocumentUriString === "notAtAllATextEditor", rather than being the value as undefined.
                    
                    // NOTE THAT WE OUGHT NOT HERE SET this.currentActiveDocumentUriString = this.transientActiveDocumentUriString, 
                    // WITHIN THIS CLAUSE, 
                     
                    // So the following are special case measures taken to cover all the user experience eventualities I can think of.
                    console.log(this.currentActiveDocumentUriString, "is current");
                    console.log(this.transientActiveDocumentUriString, "is trans");
                    console.log('SPECIAL MEASURES REQUIRED');
                    console.log('this.aWebviewIsCurrentlyInFocus is :', this.aWebviewIsCurrentlyInFocus);

                    if (this.transientActiveDocumentUriString === 'notAtAllATextEditor'){
                        //this.aWebviewIsCurrentlyInFocus = webviewIsVisible; // This should be as false at this stage
                    }

                
                }

                // This conditional processing is effective because if currentActiveDocumentUriString is undefined, presumably because
                // if currentActiveDocumentUriString was undefined, prior than the variable as transientActiveDocumentUriString
                // being become set by eventListenerDisposable001 = vscode.window.onDidChangeActiveTextEditor, then the 
                // currentActiveDocumentUriString won't change from what it was. In this case, 
                // webviewManager.currentActiveDocumentUriString = presentActiveDocumentUriString
                // would have become set within the logic of 
                // commandDisposable001 = vscode.commands.registerCommand("whisperedit.createOrShowWebview", ...),
                // whereby if prior there should have been no presentActiveDocumentUriString then the 
                // commandDisposable001 would have already returned.
            }
        },
        undefined,
        context.subscriptions
        );        
        

        panelNew.onDidDispose(() => {
            // Don't forget to dispose the eventListener disposable!!!
            // viewStateDisposable.dispose();

            // We have the webview. Need to find the key and the viewTypeId
            const foundKeyFromThePanel = this.findKeyByWebviewPanelFromDocumentWebviews(panelNew, this.documentWebviews);
            const foundViewTypeIdFromPanel = this.findIdByWebviewPanelFromDocumentWebviews(panelNew, this.documentWebviews);
            if (foundKeyFromThePanel && foundViewTypeIdFromPanel){
                // clear documentWebViews
                this.deleteValueFromSetOfDocumentWebviews(foundKeyFromThePanel, [foundViewTypeIdFromPanel, panelNew], this.documentWebviews);
                // clear primaryWebviewForDocument. Here the primaryWebviewForDocument has been passed on like a batton if the initial webview has been closed, corresponding to the positive evaluation clause. Recall that we are, within this function dealing with webview that got to be birthed as a consequence of a split, be that upon a webview which WAS the primary one at whatever stage, or NOT.

                if (this.primaryWebviewForDocument.has(foundKeyFromThePanel)){ // if this panel which is now deleted from the documentWebviews WAS the primaryWebview for this uriKey
                const value = this.primaryWebviewForDocument.get(foundKeyFromThePanel);
                // Check whether this value exists
                    if (value && value[0] === foundViewTypeIdFromPanel) {
                        // What was taken away from documentWebViews is the same as the value of primaryWebviewFroDocument corresponding to this uriKey (foundKeyFromThePanel)
                        // So, let it be that if there are no other webviews open corresponding to this foundKeyFromThePanel then myFirstInnerArrayElement is not found
                        let innerSetItem: Set<[string, vscode.WebviewPanel]> | undefined = this.documentWebviews.get(foundKeyFromThePanel);
                        // Is there any grape (myFirstInnerArrayElement) left on the bunch corresponding to this uriKey? If so, pluck it.
                        let myFirstInnerArrayElement = innerSetItem?.values().next().value;
                        if (!myFirstInnerArrayElement){ // There was no other remaining grape, so delete this uriKey from primaryWebviewForDocument
                            this.primaryWebviewForDocument.delete(foundKeyFromThePanel); // This deletes the key-value pair   
                        } else { // The grape exists, so therefore another webview exists corresponding to this uri key, so set the primaryWebviewforDocument to its first remaining set element 
                            this.primaryWebviewForDocument.set(foundKeyFromThePanel, myFirstInnerArrayElement);
                        }     
                    } else { // Here, the primaryWebviewForDocument has NOT been passed on like a batton and the initially opened webview still retains it. We therefore are dealing with a webview that has oringinated from a split which CANNOT possibly posess this batton.
    
                        // clear activeWebviews
                        if (this.activeWebviewForDocument.has(foundKeyFromThePanel)){
                            // Clear activeWebviewForDocument
                            const value = this.activeWebviewForDocument.get(foundKeyFromThePanel);
                            // Check whether the value exists and clear it
                            if (value) {
            
                                // Set the entry to undefined      
                                this.activeWebviewForDocument.delete(foundKeyFromThePanel);
                            }                  
                        }
                    }                  

                }
            }   
        });

        // We return in order to set up the webview content skeleton within activate. We must refer to an instance of the Subtitles
        // class within activate, and this is only available within the scope of the activate function.

        return { WvIdTo: uniqueViewTypeId, panelTo: panelNew };

    }

    public broadcastToOtherWebviews(id: string, segmentHTML: string, mutationToReceivingUndoStack: string | undefined = undefined, objectToAddOptionallyToUndoStack: object | undefined = undefined, webviewPanel: vscode.WebviewPanel){

        const foundKey: string | null = this.findKeyByWebviewPanelFromDocumentWebviews(webviewPanel, this.documentWebviews);
        const foundViewTypeId = this.findIdByWebviewPanelFromDocumentWebviews(webviewPanel, this.documentWebviews);

        let grapes;
        if (foundKey && this.documentWebviews.has(foundKey)){
            grapes = this.documentWebviews.get(foundKey);
        }

        if (grapes){
            for (const panel of grapes) {
                if (panel[0] !== foundViewTypeId){
                    // Here we are sending the broadcast to be received by all webviews except the sender
                    if (mutationToReceivingUndoStack && objectToAddOptionallyToUndoStack){
                        panel[1].webview.postMessage({ receivedBroadcast: 'broadcastBlobReceivedByWebviews', segmentId: id, segmentHTML: segmentHTML, mutationToReceivingUndoStack: mutationToReceivingUndoStack, objectToAddOptionallyToUndoStack: objectToAddOptionallyToUndoStack });
                    } else {
                         panel[1].webview.postMessage({ receivedBroadcast: 'broadcastKeyPressReceivedByWebviews', segmentId: id, segmentHTML: segmentHTML });
                    }
                }
            }
        } else {
            console.log('No panels found for the given key.');
        }
    }

    // Disposes all tracking and cleans up resources 
    public dispose(): void {
        // Dispose all data structures from documentWebviews
        for (const [key, webviewSet] of this.documentWebviews) {
            // Clear all entries in the Set
            webviewSet.clear(); // Remove all entries from the Set
            // Delete the key from the Map
            this.documentWebviews.delete(key); // Delete the entire mapping
        }        

        // Dispose all data structures from primaryWebviewForDocument
        for (const [key, myArray] of this.primaryWebviewForDocument){
            // Check whether the value exists and clear it
                if (myArray) {

                    // Delete the entry    
                this.primaryWebviewForDocument.delete(key);
            }  
        }
        
        // Dispose all data structures from activeWebviewForDocument
        for (const [key, myArray] of this.activeWebviewForDocument){
            // Check whether the value exists and clear it
                if (myArray) {

                    // Delete the entry      
                this.activeWebviewForDocument.delete(key);
            }  
        }
        
        // Clear all maps
        this.documentWebviews.clear();
        this.primaryWebviewForDocument.clear();
    }
}
