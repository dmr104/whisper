import * as vscode from 'vscode';

export type ReturnValue = { uniqueViewTypeId: string, panel: vscode.WebviewPanel, newlyCreated: boolean }

type myMap = Map<string, Set<[string, vscode.WebviewPanel]>>

interface HandlerObject {
        webviewType: string,
        theCurrentFocusOfThisParticularWebview: boolean,
        valueAsArray: [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel],
        webviewIsVisible: boolean,
        foundKey: string | null
    }


export class WebviewManager implements vscode.Disposable {
    // WE HERE DEAL WITH THE PREVENTION TILL A RACE CONDITION BETWEEN THE INVOCATION OF THE EVENT LISTENER AS 
    // eventListenerDisposable001 WHICH SETS THE VARIABLE AS transientActiveDocumentUriString AND THAT OF THE 
    // EVENT LISTENER AS onDidChangeViewState WHICH RELIES UPON THIS VARIABLE HAVING BECOME SET IN ORDER TO USE IT 
    // WITHIN CONDITIONAL TESTS.

    // The execution environment of javascript is single threaded and guarantees the run to completion 
    // by synchronous tasks in the order they are given.  

    // Because JS is single-threaded, no other event can interleave between these lines, because as no await or async
    // boundary exists, and javascript never preempts synchronous statements mid-block, so operation til the sequence of 
    // lines within this function cannot be interrupted by another event here mid-block.

    // The design pattern we use to protect ourselves against this race condition is described as follows
    // Let us call our 2 event listeners A and B.

    // function do_proceed: { do_stuff; }
    // function common_processor: { returnIf (!B_state); returnIf (!A_state); Reset B_state; Reset A_state; do_proceed(); }
    // function A: { Set A_state; if (B_state) then common_processor(); }
    // function B: { Set B_state; common_processor(); }

    // If A arrives first and then B, then either B arrives while A is FINISHED processing, or B arrives DURING the 
    // processing til A. Let us call these 2 scenarios, 1 and 2 respectively.
    
    // **** Scenario 1 goes as follows ****
    // A is triggered
    // A sets A_state 
    // A does if (B_state) bypassing common_processor()
    // end A
    // B is triggered
    // B sets B_state and continues to common_processor()
    // B verifies B_state and verifies A_state and then Resets B_state and Resets A_state and continues until
    // do_proceed()
    // end B

    // **** Scenario 2 goes as follows ****
    // A is triggered
    // A sets A_state and continues, at which point, incidentally, either now, or prior,
    // B is triggered
    // But A must continue its synchronous processing, and so as B_state is not set, it returns
    // end A 
    // Now B sets B_state and continues to invoke common_processor()
    // B verifies B_state and A_state are set and resets B_state and resets A_state and continues to do_proceed()
    // end B 

    // If B arrives first and then A, then either A arrives while B is FINISHED processing, or A arrives DURING the 
    // processing til B. Let us call these 2 scenarios, 3 and 4 respectively.

    // **** Scenario 3 goes as follows ****
    // B is triggered
    // B sets B_state and continues to common_processor()
    // B verifies B_state and then continues to do if (!A_state) then returns, leaving B_state untouched 
    // end B
    // A is triggered
    // A sets A_state
    // A does if (B_state) and continues to common_processor()
    // A verifies B_state and then verifies A_state and Resets B_state and Resets A_state, and continues until
    // do_proceed()
    // end A

    // **** Scenario 4 goes as follows ****
    // B is triggered
    // B sets B_state and proceeds to common_processor()
    // B verifies B_state and continues, at which point, incidentally, either now, or prior,
    // A is triggered
    // B must continue its synchronous processing, and so B does if (!A_state) then return, 
    // end B
    // A after having set A_state does if B_state then continue to common_processor()
    // Now A verifies B_state and then verifies A_state and then Resets B_state and Resets A_state and continues until 
    // do_proceed()
    // end A

    // Now to modify the logic such an event C with the same logic than event B interacts with event A in the same way. Thus,
    
    // function do_proceed: { do_stuff; }
    // function common_processor: { returnIf ((!BC_state) || (!A_state)); Reset BC_state; Reset A_state; do_proceed(); }
    // function A: { Set A_state; if (BC_state) then common_processor(); }
    // function B: { Set BC_state; common_processor(); }
    // function C: { Set BC_state; common_processor(); }
    

    // A_state: TypeA | undefined;
    // BC_state: { source: TypeB | TypeC, event: vscode.EventData} | undefined;
    //
    // onEventA(dataA: TypeA) {
    //      this.A_state = dataA;
    //      if (this.BC_state) {
    //      this.common_processor();
    //      }
    // } 
    //
    // onEventB(dataB: TypeBC) {
    //      this.BC_state = { source: 'B', event: dataB};
    //      this myargObject = <some state within eventB>
    //      if (this.BC_state) {
    //      this.common_processor();
    //      }
    // } 
    //
    // onEventC(dataC: TypeBC) {
    //      this.BC_state = { source: 'C', event: dataC};
    //      this myargObject = <some state within eventC>
    //      if (this.BC_state) {
    //      this.common_processor();
    //      }
    // } 
    //
    // public common_processor(this.myargObject): void {
    //      if(!A_state || !BC_state) then return;
    //      A_state = undefined;
    //      BC_state = undefined
    //      do_proceed(this.myargObject)
    // }

    // Now, **** Scenario 1 (where A arrives before B, while B arrives after A has finished), goes as follows **** 
    // A is triggered
    // A sets A_state 
    // A does if (BC_state) bypassing common_processor()
    // end A
    // B is triggered
    // B sets BC_state and continues to common_processor()
    // B verifies BC_state and verifies A_state and then Resets BC_state and Resets A_state and continues until
    // do_proceed()
    // end B

    // The same logic applies to **** Scenario 1 (where A arrives before C, while C arrives after A has finished)**** 

    // Now, **** Scenario 2 (where A arrives before B, while B arrives before A has finished) goes as follows ****
    // A is triggered
    // A sets A_state and continues, at which point, incidentally, either now, or prior,
    // B is triggered
    // But A has to continue to run to completion, and so
    // A discovers that BC_state is not set and returns
    // end A 
    // B now sets BC_state and proceeds to invoke common_processor()
    // B verifies BC_state and A_state are set and resets both and continues to do_proceed()
    // end B 

    // The same logic applies to **** Scenario 2 (where A arrives before C, while C arrives before A has finished)****

    // Now, **** Scenario 3 (where B arrives before A, while A arrives after B has finished), goes as follows **** 
    // B is triggered
    // B sets BC_state and continues to common_processor()
    // B verifies BC_state and then continues to do if (!A_state) then returns, leaving BC_state untouched 
    // end B
    // A is triggered
    // A sets A_state
    // A does if (BC_state) and continues to common_processor()
    // A verifies BC_state and then verifies A_state and Resets B_state and Resets A_state, and continues until
    // do_proceed()
    // end A

    // The same logic applies to **** Scenario 3 (where C arrives before A, while A arrives after C has finished)**** 

    // And, now, **** Scenario 4 (where B arrives before A, while A arrives before B has finished), goes as follows ****
    // B is triggered
    // B sets BC_state and proceeds to common_processor()
    // B verifies BC_state and continues, at which point, incidentally, either now, or prior,
    // A is triggered
    // B must continue its synchronous processing, and so
    // B does if (!A_state) then return, 
    // end B
    // A now, after having set A_state, does if BC_state then continue to common_processor()
    // A now verifies B_state and then verifies A_state and then Resets B_state and Resets A_state and continues until 
    // do_proceed()
    // end A
   
    // Recall that the purpose of the use til this design pattern is because A sets a variable which is used by either B or C, 
    // and this order of processing is now guaranteed, because the code that reads this variable set within A, lives inside of 
    // do_proceed(), and not previously within the wrapper function as common_processor, and because function A sets and 
    // computes A_state AFTER function A has completed its processing, and thereby has thus set the variable in question 
    // that B is to use. 

    // The following variable is used to test, within the wrapper function as attemptTheOnDidChangeViewStateLogic, whether 
    // the A_state has already been set, and if not we return.  That is, our A_state is as the following variable 
    public handlerEventListenerDisposable001Output_A: 'eventListenerDisposable001DidSetTransientActiveDocumentUriStringFirst' | undefined = undefined;

    // The following variable as eitherCreateOrShowWebviewOrSplitWebviewEventData, is used to test for whether 
    // the intrinsically named eventListener as eventListenerDisposable001 has already occurred when processing 
    // the eventListener as eventListenerDisposable001 within the file as extension.ts. If so, we shall eventually 
    // proceed with the logic of doProceedToRunTheLogicWithinOnDidChangeViewState by the calling till 
    // attemptTheOnDidChangeViewStateLogic, as within this latter's function we know that processing should continue 
    // within it due to eitherCreateOrShowWebviewOrSplitWebviewEventData being defined by either onDidChangeViewState_B,
    // or onDidChangeViewState_C, whereas the variable as handlerEventListenerDisposable001Output_A is having been defined by 
    // eventListenerDisposable001.

    // However, IF, at this point (prior than the invocation of eventListenerDisposable001), 
    // an invocation til onDidChangeViewState_B (within createOrShowWebview) or onDidChangeViewState_C (within 
    // splitWebview) HAS NOT already occurred, then the processing til the chain of events from eventListenerDisposable001 
    // (function A) will cease, leaving the processing till the events of onDidChangeViewState_B or the processing till 
    // the events of onDidChangeViewState_B as the remaining pathway to proceed.
    public eitherCreateOrShowWebviewOrSplitWebviewEventData: { 
        source: 'handlerOnDidChangeViewStateEventDataOfSplitWebview' | 'handlerOnDidChangeViewStateEventDataOfCreateOrShowWebview', 
        event: vscode.WebviewPanelOnDidChangeViewStateEvent } | undefined; 
    public handlerOnDidChangeViewStateEventDataOfSplitWebview: vscode.WebviewPanelOnDidChangeViewStateEvent | undefined;
    
    // The following definitely assigned variable captures the arguments which are necessary in order to invoke the 
    // function as doProceedToRunTheLogicWithinOnDidChangeViewState (which is as our function as do_proceed()), wrapped 
    // within our function as attemptTheOnDidChangeViewStateLogic (which is as our function as common_processor()).

    // Within the eventListener as onDidChangeViewState_B (from createOrShowWebview) or the eventListener as 
    // onDidChangeViewState_C (from splitWebview) this variable is passed directly as an argument to the function 
    // as doProceedToRunTheLogicWithinOnDidChangeViewState() (which is as our function as do_proceed()), while 
    // within the event listener as eventListenerDisposable001 (which is as our function as function_A), the 
    // function as doProceedToRunTheLogicWithinOnDidChangeViewState() is passed this same argument via the wrapper 
    // function as attemptTheOnDidChangeViewStateLogic().

    public handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C!: HandlerObject;

    public attemptTheOnDidChangeViewStateLogic(){
        if (!this.handlerEventListenerDisposable001Output_A || !this.eitherCreateOrShowWebviewOrSplitWebviewEventData){
            return;
        }

        this.handlerEventListenerDisposable001Output_A = undefined;
        this.eitherCreateOrShowWebviewOrSplitWebviewEventData = undefined;

        // Note that to avoid a race condition between eventListenerDisposable001 and this present 
        // .onDidChangeViewState, 
        // we have specifically used a design pattern involving delegation to 
        // doProceedToRunTheLogicWithinOnDidChangeViewState in a way which is specified and 
        // documented at the beginning of this very file.
        console.log("from wrapper as attemptTheOnDidChangeViewStateLogic");
        this.doProceedToRunTheLogicWithinOnDidChangeViewState(this.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C);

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

    // We need to write a helper function which will search for a particular WebviewPanel within the documentWebviews 
    // structure when we know its viewType ID
    public findWebviewPanelByIdFromDocumentWebviews(viewTypeId: string, documentWebviews: myMap ): vscode.WebviewPanel | null {
          for (const [key, webviewSet] of documentWebviews) {
            
            for (const [id, webviewPanel] of webviewSet) {
                if (id === viewTypeId){
                    return webviewPanel;
                }
            }
        }
        return null; 
    }

    // We need to write a helper function which will add a value to a particular Set within documentWebviews
    public addValueToSetOfDocumentWebviews(key: string, value: [string, vscode.WebviewPanel], myMapping: myMap){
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
 
    // The following variable is a mapping between the webviewManager.currentActiveDocumentUriString and 
    // the object which contains the actualJsonRecord stored in memory for this open TextEditor. We will 
    // have to set its value and its mapping whenever we createOrShowWebview.  We do this in 
    // commandDisposable001, and retrieve its value in commandDisposable004 and in commandDisposable002.    
    public uriToJsonMapping: Map<string | null, any> = new Map();

    // We need the following counter to create a unique ID (viewType) for each webview.
    private static webviewCounter: number = 1;

    public aWebviewIsCurrentlyInFocus: boolean = false;

    // The following keeps a direct association between the documentUriString and its last ACTIVE webviewPanel. It is as a 1:1 mapping, 
    // not a 1:many.  When the key is undefined we attain the precise webviewPanel which is active as its value.  This is good for 
    // us.  It allows us to select the active webview.
    public activeWebviewForDocument: Map<string, [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel]> = new Map();

    // The following variable is need to curtail the secondary eventListener firing when we are birthing a webview
    public ceaseFurtherProcessing = false;
    
    public createOrShowWebview(viewType: string, title: string, context: vscode.ExtensionContext): ReturnValue {

        // WE ARE NOT WITHIN WEBVIEW PANEL SHOW!!!!!!
        
        // WE ARE WITHIN WEBVIEW PANEL CREATE!!!!!!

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

        this.ceaseFurtherProcessing = true;

        // REMINDER: We are still within the WEBPANEL CREATE!! 


        // We will now use webViewPanel.onDidChangeViewState which fires view state of a webview panel changes. 
        // The "view state" refers to:
        // Visibility - Whether the webview is currently visible to the user (User hides/shows the webview panel)
        // Active state - Whether the webview is the currently active editor (User switches between tabs)
        // Active state - Whether the webview is the currently focused editor (Webview gets focused or loses focus)

        // We are particularly interested in onDidChangeViewState because this will allow us get and use the key as the variable as 
        // transientActiveDocumentUriString to make decisions. 

        // transientActiveDocumentUriString is set by the eventListener as eventListenerDisposable001 within the activate function 
        // to the value as undefined every time a non-TextEditor, sub as a webview, is clicked into to become within focus.  This 
        // will be perfect for our needs as it allows us to keep a record of which webview editor is currently selected.


        // We set a disposable onDidChangeViewState upon the webviewPanel panelNew
        panel.onDidChangeViewState((e: vscode.WebviewPanelOnDidChangeViewStateEvent) => {
            if (this.ceaseFurtherProcessing) { 
                this.ceaseFurtherProcessing = false;
                this.handlerEventListenerDisposable001Output_A = undefined;
                return; 
            }
            // The following is crucial state information within our race condition order delegation scheme
            this.eitherCreateOrShowWebviewOrSplitWebviewEventData = { 
                source: 'handlerOnDidChangeViewStateEventDataOfCreateOrShowWebview',
                event: e
            };

            const webviewPanel = e.webviewPanel;
            const webview = webviewPanel.webview;
            
            const webviewType = webviewPanel.viewType;
            // webviewPanel.active is true when, after having created webviews, we focus the activeTextEditor 
            // and invoke whisperedit.createOrShowWebview, or when we, after having created webviews, focus the 
            // activeTextEditor and then focus THIS particular webview, i.e. the one that got created here as the 
            // webview as 'panel' only, namely the first webview that got created.  This event also here fires 
            // when this particular webview is split, hence when the focus moves attention from this webview to 
            // the split one. When it does so the event fires once upon this particular webview we are leaving from.
            const theCurrentFocusOfThisParticularWebview = webviewPanel.active;
            const valueAsArray: [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel] = [webviewType, webview, webviewPanel];
            const webviewIsVisible = webviewPanel.visible;
            const foundKey = this.findKeyByIdFromDocumentWebviews(webviewType, this.documentWebviews);

            this.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C = {
                webviewType,
                theCurrentFocusOfThisParticularWebview,
                valueAsArray,
                webviewIsVisible,
                foundKey
            };

            // Here is our wrapper function which may invoke conditionally doProceedToRunTheLogicWithinOnDidChangeViewState().
            // We invoke this wrapper function to avoid a race condition bettwen the event listener as onDidChangeView State, 
            // and the event Listener as eventListenerDisposable001
            console.log("ondidChangeViewState from createOrShowWebview");
            this.attemptTheOnDidChangeViewStateLogic();

        },
        undefined,
        context.subscriptions
        );        


        // Handle disposal
        panel.onDidDispose((event) => {
            // Clean up 

            // We have the webview. Need to find the key and the viewTypeId
            const foundKeyFromThePanel = this.findKeyByWebviewPanelFromDocumentWebviews(panel, this.documentWebviews);
            const foundViewTypeIdFromPanel = this.findIdByWebviewPanelFromDocumentWebviews(panel, this.documentWebviews);
                if (foundKeyFromThePanel && foundViewTypeIdFromPanel){
                // clear documentWebviews
                this.deleteValueFromSetOfDocumentWebviews(foundKeyFromThePanel, [foundViewTypeIdFromPanel, panel], this.documentWebviews);

                // clear primaryWebviewForDocument. Here, the primaryWebviewForDocument has been passed on like a batton if the initial webview has been closed, corresponding to the positive evaluation clause. Recall that we are, within this function dealing with a webview that got to be birthed as a consequence of a split, be that upon a webview which WAS the primary one at whatever stage, or NOT.
                if (this.primaryWebviewForDocument.has(foundKeyFromThePanel)){ // if this panel which is now deleted from the documentWebviews WAS the primaryWebview for this uriKey
                    const primaryValue = this.primaryWebviewForDocument.get(foundKeyFromThePanel);

                    let innerSetItem: Set<[string, vscode.WebviewPanel]> | undefined = this.documentWebviews.get(foundKeyFromThePanel);
                    // Is there any grape (myFirstInnerArrayElement) remaining on the bunch corresponding to this uriKey? If so, pluck it.
                    let myFirstInnerArrayElement = innerSetItem?.values().next().value;

                    // Check whether this current webview we are deleting is the primaryValue 
                        if (primaryValue && primaryValue[0] === foundViewTypeIdFromPanel) { // if it is.
                            // In this clause, what was taken away from documentWebviews is the same than the value of primaryWebviewForDocument corresponding to this uriKey (foundKeyFromThePanel)
                            // So, if it be that if there are no other webviews open corresponding to this foundKeyFromThePanel then myFirstInnerArrayElement is not found
                            // If there are no other webviews open corresponding to this foundKeyFromThePanel then myFirstInnerArrayElement is not found
                            if (!myFirstInnerArrayElement){ // There was no other remaining grape, so delete this uriKey from primaryWebviewForDocument
                                this.primaryWebviewForDocument.delete(foundKeyFromThePanel); // This deletes the key-value pair
                                if (this.activeWebviewForDocument.has(foundKeyFromThePanel)){
                                    let myActiveValue = this.activeWebviewForDocument.get(foundKeyFromThePanel);
                                    if (myActiveValue && myActiveValue[0] === foundViewTypeIdFromPanel){
                                        this.activeWebviewForDocument.delete(foundKeyFromThePanel);
                                    }
                                }
                            } else { // Another webview exists corresponding to this uri key (the grape exists), so set the primaryWebviewforDocument to its first remaining set element 
                                this.primaryWebviewForDocument.set(foundKeyFromThePanel, myFirstInnerArrayElement);
                            }
                        }  else {
                            // It is impossible that the primaryWebviewForDocument has been passed on like a batton from this particular webview we are closing, because to do so we would have needed to have closed it before we are now closing it, which is impossible. So therefore this clause is impossible, and only mentioned in passing as a note to the developer
                        }                
                    }
                }
                this.aWebviewIsCurrentlyInFocus = false;    
            });
          
        return { uniqueViewTypeId: uniqueViewTypeId, panel: panel, newlyCreated: true };
    }


    // We need the following function within the event Handler of splitWebview as panelNew.onDidChangeViewState
    public doProceedToRunTheLogicWithinOnDidChangeViewState(inputObj: any ): any {
        const { 
                webviewType,
                theCurrentFocusOfThisParticularWebview,
                valueAsArray,
                webviewIsVisible,
                foundKey
            } = inputObj;

            console.log("doProceedToRunTheLogic ran");
            
            // WHEN WE ARE COMING AWAY FROM A WEBVIEW (MOVING FOCUS AWAY FROM IT),
            // THIS PARTICULAR WEBVIEW WILL BE THE ONE WHICH WE ARE MOVING AWAY FROM;
            // AND WHEN ARE MOVING FOCUS TO A WEBVIEW, 
            // THIS PARTICULAR WEBVIEW WILL BE THE ONE WHICH WE ARE MOVING TOWARDS

            // When we consider "which route we are shifting the focus from and to" I mean that we could 
            // be moving the focus from:

            // 1) a webview which had been created by createOrShow webview
            // 2) a webview that had been created by splitWebview
            // 3) a textEditor
            // 4) some other focus;

            // and that we could be moving the focus to: 

            // 1) a webview which had been created by createOrShow webview
            // 2) a webview that had been created by splitWebview
            // 3) a textEditor
            // 4) some other focus
            
            // Note that when one TextEditor becomes focused from a different TextEditor losing til its focus, 
            // this.currentActiveDocumentUriString now becomes the uri of this now focused textEditor within our 
            // event listener as eventListenerDisposable001, (which I will subsequently here refer to as TE_Fired)  
            
            // Observe the following table of what fires when:

            // type_of_trans    | TE_fired  | create    | split | oDCreate  | oDSplit   | wrapper   | doProceed |
            // -----------------+-----------+-----------+-------+-----------+-----------+-----------+-----------|
            // TE -> createCr   | x         | 1         |       |           |           |           |           |
            // create => TE     | 2         |           |       | 1         |           | 3         | 4         |
            // TE => create     | 1         |           |       | 2         |           | 3         | 4         |
            // create -> split  |           |           | 1     | x         |           |           |           |
            // split => TE      | 2         |           |       |           | 1         | 3         | 4         |
            // TE => split      | 1         |           |       |           | 2         | 3         | 4         |
            // split -> split   |           |           | 1     |           | x         |           |           |
            // split => create  |           |           |       | 2         | 1         |           |           |     
            // create => split  |           |           |       | 1         | 2         |           |           |
            // TE -> createSh   | 1         |           |       | 2         |           | 3         | 4         |
            // split -> create      ............... is blocked ...................
            // TE -> split          ............... is blocked ...................
            // create -> create     ............... is blocked ...................

            // ***** TABLE KEY ******
            // TE -> create = from a TextEditor we invoked the command as whisperedit.createOrShowWebview.
            // TE => split = from a TextEditor when we shifted the focus from this TE to a webview which had been birthed by splitWebview
            // TE -> createCr = that a webviewManager.createOrShow is invoked on textEditor resulting in a create
            // TE -> createSh = that a webviewManager.createOrShow is invoked on textEditor resulting in a show
            // TE_fired = eventListenerDisposable001
            // create = the command as webviewManager.createOrShowWebview
            // split = the command as webviewManager.splitWebview
            // oDCreate = the event Listener as .onDidChangeViewState from within webviewManager.createOrShowWebview
            // oDSplit = the event Listener as .onDidChangeViewState from within webviewManager.splitWebview
            // wrapper = the command as attemptTheOnDidChangeViewStateLogic
            // doProceed = the command as doProceedToRunTheLogicWithinOnDidChangeViewState
            // an x in the column means that further processing stops here at this point within the chain of events 

            // From the above table we can see that doProceed fires within 5 eventualities:
            // 1. create => TE
            // 2. TE => create
            // 3. split => TE 
            // 4. TE => split
            // 5. TE -> createSh

            // None of these eventualities involve a webview panel being birthed, and all 5 of these 
            // eventualities involve shifts of focus either from a webpanel to a textEditor, or from a 
            // textEditor to a webpanel.
            console.log("anchor2");
        
            
        if (theCurrentFocusOfThisParticularWebview){
            // This condition is true in the eventualities when:
            // 2. TE => create
            // Here, we are moving focus away from the textEditor to the webview which had been birthed by 
            // createOrShowWebview. So in this case, we want that as the webview is gaining focus that 
            this.aWebviewIsCurrentlyInFocus = webviewIsVisible; // webviewIsVisible should be as true at this stage
            // In addition to this, as we are now returning to the webview which had been birthed by 
            // createOrShowWebview from another a textEditor, we need to update the following record of the 
            // active webview by this eventuality that this particular webview, which had been birthed by a 
            // createOrShowWebview, becomes into focus
            if (foundKey){
                this.activeWebviewForDocument.set(foundKey, valueAsArray);
            } else {
                vscode.window.showErrorMessage("the key corresponding to the name of this webview cannot be found within the Map as documentWebviews when theCurrentFocusOfThisParticularWebview has the value as :", theCurrentFocusOfThisParticularWebview);
            }

            // 4. TE => split
            // The same reasoning also applies 

            // 5. TE => createSh
            // As we are coming away from a textEditor, moving focus to a webview which had previously 
            // been created by createOrShow webview, the same reasoning applies that as the webview is 
            // gaining focus, we set the same variables than above in the same values.                
            
            // THUS IN ALL THESE EVENTUALITIES, THE USER IS SHIFTING THE FOCUS TO A PARTICULAR WEBVIEW 
            // FROM A CORRESPONDING TEXT EDITOR. 

        } else { // theCurrentFocusOfThisParticularWebview === false within eventualities:
            // // 1. create => TE 
            // We need to set aWebviewIsCurrentlyInFocus to be false in this eventuality because we are moving away 
            // from a webview to a textEditor. What we are coming away from is the webview created by createOrShowWebview, 
            // and so the following variable ought to be set false. 
            this.aWebviewIsCurrentlyInFocus = webviewIsVisible; // webviewIsVisible should be false at this stage

            // 3. split => TE 
            // As here, we are moving away from the webview we set the same variable false. 

            // IN ALL THESE EVENTUALITIES WITHIN THIS CLAUSE, THE USER HAS DEPARTED FROM A PARTICULAR 
            // WEBVIEW WHICH HAD EITHER BEEN BIRTHED BY CREATEORSHOWWEBVIEW OR BY SPLITVIEW, TO A TEXTEDITOR.
        } 
        // Setting the following variable to undefined leads to consistent logical behaviour 
        // when we have more than one bunch of grapes open. Without it, an onDidChangeViewState on either
        // createOrShowWebview, or splitWebview can set this variable, leading to an automatic invocation 
        // til attemptTheOnDidChangeViewStateLogic by eventListenerDisposable001 
        // (vscode.window.onDidChangeActiveTextEditor), which does no longer fail when it ought as both
        // this.handlerEventListenerDisposable001Output_A and 
        // this.eitherCreateOrShowWebviewOrSplitWebviewEventData are set
        //this.eitherCreateOrShowWebviewOrSplitWebviewEventData = undefined;
    };

    public splitWebview(viewType: string, title: string, context: vscode.ExtensionContext): { WvIdTo: string, panelTo: vscode.WebviewPanel | undefined } {
        // To indicate to the calling function that we wish the calling function to return unless
        // we are within a webview, we return the following to it.
            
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
        
        this.ceaseFurtherProcessing = true;
        
        // We set a disposable onDidChangeViewState upon the webviewPanel panelNew
        panelNew.onDidChangeViewState((e: vscode.WebviewPanelOnDidChangeViewStateEvent) => {
            if (this.ceaseFurtherProcessing) { 
                this.ceaseFurtherProcessing = false;
                this.handlerEventListenerDisposable001Output_A = undefined;
                return; 
            }
            // The following is crucial state information within our race condition order delegation scheme
            this.eitherCreateOrShowWebviewOrSplitWebviewEventData = { 
                source: 'handlerOnDidChangeViewStateEventDataOfSplitWebview',
                event: e
            };

            const webviewPanel = e.webviewPanel;
            const webview = webviewPanel.webview;
            
            const webviewType = webviewPanel.viewType;
            // webviewPanel.active is true when, after having created webviews, we focus the activeTextEditor 
            // and invoke whisperedit.createOrShowWebview, or when we, after having created webviews, focus the 
            // activeTextEditor and then focus THIS particular webview, i.e. the one that got created here as the 
            // webview as 'panel' only, namely the first webview that got created.  This event also here fires 
            // twice when the this particular webview is split, hence when the focus moves attention from this webview to 
            // the split one : once upon the webview we are leaving from, and a second time upon this particular 
            // webview we are moving to
            const theCurrentFocusOfThisParticularWebview = webviewPanel.active;
            const valueAsArray: [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel] = [webviewType, webview, webviewPanel];
            const webviewIsVisible = webviewPanel.visible;
            const foundKey = this.findKeyByIdFromDocumentWebviews(webviewType, this.documentWebviews);

            this.handlerOnDidChangeViewStateSavedObjectOfWebview_B_Or_C = {
                webviewType,
                theCurrentFocusOfThisParticularWebview,
                valueAsArray,
                webviewIsVisible,
                foundKey
            };

            // Here is our wrapper function which may invoke conditionally doProceedToRunTheLogicWithinOnDidChangeViewState().
            // We invoke this wrapper function to avoid a race condition bettwen the event listener as onDidChangeView State, 
            // and the event Listener as eventListenerDisposable001
            console.log("onDidChangeViewState from splitWebview");
            this.attemptTheOnDidChangeViewStateLogic();

        },
        undefined,
        context.subscriptions
        );        
        

        panelNew.onDidDispose(() => {

            // We have the webview. Need to find the key and the viewTypeId
            const foundKeyFromThePanel = this.findKeyByWebviewPanelFromDocumentWebviews(panelNew, this.documentWebviews);
            const foundViewTypeIdFromPanel = this.findIdByWebviewPanelFromDocumentWebviews(panelNew, this.documentWebviews);
            if (foundKeyFromThePanel && foundViewTypeIdFromPanel){
                // clear documentWebViews
                this.deleteValueFromSetOfDocumentWebviews(foundKeyFromThePanel, [foundViewTypeIdFromPanel, panelNew], this.documentWebviews);

                // clear primaryWebviewForDocument. Here, the primaryWebviewForDocument has been passed on like a batton if the initial webview has been closed, corresponding to the positive evaluation clause. Recall that we are, within this function dealing with a webview that got to be birthed as a consequence of a split, be that upon a webview which WAS the primary one at whatever stage, or NOT.
                if (this.primaryWebviewForDocument.has(foundKeyFromThePanel)){ // this panel which is now deleted from the documentWebviews WAS the primaryWebview for this uriKey
                // primaryWebviewForDocument: Map<string, [string, vscode.WebviewPanel]>
                const primaryValue = this.primaryWebviewForDocument.get(foundKeyFromThePanel);

                let innerSetItem: Set<[string, vscode.WebviewPanel]> | undefined = this.documentWebviews.get(foundKeyFromThePanel);
                // Is there any grape (myFirstInnerArrayElement) remaining on the bunch corresponding to this uriKey? If so, pluck it.
                let myFirstInnerArrayElement = innerSetItem?.values().next().value;

                // Check whether this current webview we are deleting is the primaryValue 
                    if (primaryValue && primaryValue[0] === foundViewTypeIdFromPanel) { // if it is.
                        // In this clause, what was taken away from documentWebviews is the same than the value of primaryWebviewForDocument corresponding to this uriKey (foundKeyFromThePanel)
                        // So, if it be that if there are no other webviews open corresponding to this foundKeyFromThePanel then myFirstInnerArrayElement is not found
                        if (!myFirstInnerArrayElement){ // There was no other remaining grape, so delete this uriKey from primaryWebviewForDocument
                            this.primaryWebviewForDocument.delete(foundKeyFromThePanel); // This deletes the key-value pair
                            
                        } else { // The grape exists, so therefore another webview exists corresponding to this uri key, so set the primaryWebviewforDocument to its first remaining set element 
                            this.primaryWebviewForDocument.set(foundKeyFromThePanel, myFirstInnerArrayElement);
                        }     
                    } else { // Here, the primaryWebviewForDocument has NOT been passed on like a batton to this particular webview we are closing, and the relevant opened primary webview still retains it. We, therefore, are dealing with a webview that has originated from a split which CANNOT possibly possess this batton. So we leave primaryWebviewForDocument untouched, and only delete the value of activeWebviewForDocument corresponding with foundKeyFromThePanel if there are no more remaining grapes on the bunch
    
                        // clear activeWebview only if no more grapes on the bunch
                        if (this.activeWebviewForDocument.has(foundKeyFromThePanel)){
                            const activeValue = this.activeWebviewForDocument.get(foundKeyFromThePanel);
                            // Check whether the activeValue exists
                            if (activeValue && activeValue[0] === foundViewTypeIdFromPanel) {
                                
                                // Was there any grape (myFirstInnerArrayElement) remaining on the bunch corresponding to this uriKey? If so, as we have already gotten foundKeyFromThePanel (which corresponds with this grape which was plucked), we can use it as a test.
                                if (!myFirstInnerArrayElement){ // There was no other remaining grape, so delete this uriKey from activeWebviewForDocument
                                    this.activeWebviewForDocument.delete(foundKeyFromThePanel); // This deletes the key-value pair
                                } else { // else there is another remaining grape.
                                    // So, we shall set the activeWebviewForDocument so that it will become the same value as the primaryWebviewForDocument.  I consider this preferable than the unpredictable behaviour of setting it to whatever remaining grape on the bunch happens to become first within the Set as the value of documentWebviews
                                    // primaryWebviewForDocument: Map<string, [string, vscode.WebviewPanel]>
                                    if (primaryValue){
                                        // activeWebviewForDocument: Map<string, [string, vscode.WebviewPanel["webview"], vscode.WebviewPanel]>
                                        this.activeWebviewForDocument.set(foundKeyFromThePanel, [ primaryValue[0], primaryValue[1].webview, primaryValue[1] ]);
                                    } 
                                } 
                            }                  
                        }
                    }                  

                }
            }
                this.aWebviewIsCurrentlyInFocus = false;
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
