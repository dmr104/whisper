
// Script run within the webview itself.
(function () {

	// Get a reference to the VS Code webview api.
	// We use this API to post messages back to our extension.
	const vscode = acquireVsCodeApi();
	// The undoStack will enable the user to reverse the changes to editing.
	const undoStack = [];

	// The following is needed to control what happens upon the processOnUndo logic when there is one element on the stack.
	// Was the last button press an Undo Button, or did the last change come from a Bold, Italic, Underline, or a simple text change?
	let theLastKnownEventToHaveOccurredUponTheUndoStack = { wasAnIncrement: true };

	// Likewise, the following boolean is needed to overcome a special use-case of within the same div of, bold, then text-change,
	// then scrubber, then another text change without changing the div.  Here, now without this variable, a subsequent undo 
	// would eliminate both text changes in one swoop, which would not be the correct order of things.  
	let theLastButtonPress = { wasA: null };

	// The following variable is for if we select a div we are currently within via an input.
	let globalStoredDivIdOfBlob = null;

	// The following is used to pass the event.target.id of where the mouse is clicked to applyFormat
	let globalClickBlobId = JSON.parse(localStorage.getItem('globalClickBlobId')) || undefined;
	
	let globalLastGrabbedBlobFromDOM = { id: null, innerHTML: "", textContent: "" };
	
	// the following flag is used to control the logic of the change style button press
	let changedView = false;
	
	let splurgeContainer;

	splurgeContainer = document.getElementById('splurge');

	let globalDebugModeSet = false;

	// The following eventListener is to be fired when the DOMContent of the page has loaded.  The message will be 
	// used in the extension in order to trigger the initial population of the webview by the data structure.
	window.addEventListener('DOMContentLoaded', () => {			
		vscode.postMessage({
			type: 'webviewReady',
			text: 'Webview is loaded and ready to receive content.'
		});
	
		document.getElementById("boldBtn").addEventListener("click", (e) => {
			applyFormat("bold");
		}
			
		);
		document.getElementById("italicBtn").addEventListener("click", (e) => applyFormat("italic"));
		document.getElementById("underlineBtn").addEventListener("click", () => applyFormat("underline"));
		// allow the user to toggle whether he/she sees the contenteditable divs
		document.getElementById("changeBtn").addEventListener("click", () =>  applyChangeButton());
		
		// Undo button logic
		document.getElementById("undoBtn").addEventListener("click", () => processOnUndoButton());
		
		// Scrubber button
		document.getElementById("scrubberBtn").addEventListener("click", (e) => scrubTheBlob(e));
	
		// Listener for messages from the extension. This function responds ultimately to the keybindings.  Note 
		// that we simulate a click event within processButtonClick.  Goes  
		// (keybinding with command.name) -> (args.command) -> (simulate button press in toolbar)
		window.addEventListener('message', event => {
			const message = event.data;
			if (message.command){
				processButtonClick(message.command);
			}
			if (message.segment){
				if (globalDebugModeSet) {
					console.log('myText to addSegmentToSplurge from addEventListener is :', message.segment);
					console.log('id to addSegmentToSplurge from addEventListener is :', message.id);
				}
				addSegmentToSplurge(message.segment, message.id	);
			}
			if (message.segmentFromJson){
				if (globalDebugModeSet) {
					console.log('myText to addSegmentToSplurge from message.segmentFromJson is :', message.segmentFromJson);
					console.log('id to addSegmentToSplurge from message.segmentFromJson is :', message.id);
				}
				addSegmentToSplurge(message.segmentFromJson, message.id);
			}
			// The following is used by the exportAllFormats command
			// The following is necessary so that when a webview is closed we don't receive 
			// instructions or data from the export to all file formats command.   
			if (message.getDataFromDOM === 'grabWholeSplurgeFromWebview'){
				const currentSplurgeElement = document.getElementById('splurge');
				if (currentSplurgeElement) {
						vscode.postMessage({ type: 'gotWholeSplurgeFromDOM', data: currentSplurgeElement.innerHTML});
					} else {
						console.log('Splurge element not found at the time of event, having received message.getDataFromDOM === "grabWholeSplurgeFromWebview" from the extension backend.');
				}
			}
			// The following is used by the slitWebview command.  
			// It is necessary because 'gotWholeSplurgeFromDOM', which we send to the extension, 
			// does not contain the undoStack.  'anotherGottenWholeSplurgeFromDOM' will do.
			// We are now in the process of broadcasting from one webview to many via the extension middleman
				if (message.getDataFromDOM === 'anotherGrabWholeSplurgeFromWebview'){
				const currentSplurgeElement = document.getElementById('splurge');
				if (currentSplurgeElement) {
						vscode.postMessage({ type: 'anotherGottenWholeSplurgeFromDOM', data: currentSplurgeElement.innerHTML, undoStackContent: undoStack});
					} else {
						console.log('Splurge element not found at the time of event, having received message.getDataFromDOM === "anotherGrabWholeSplurgeFromWebview" from the extension backend.');
				}
			}

			if (message.postDataFromExtension === 'grabbedWholeSplurge') {
				let myGrabbedSplurge = document.getElementById('splurge');
				if (myGrabbedSplurge) {
					if (globalDebugModeSet){
						console.log('myGrabbedSplurge from postDataFromExtension eventListener', myGrabbedSplurge);
					}
					// populate the splurge from the extension to the webview
					myGrabbedSplurge.innerHTML = message.data;
					console.log('undoStackContent is :', message.receivedUndoStackContent);
					for (const item of message.receivedUndoStackContent){
						undoStack.push(item);
					}
				}
			}
			// The following is for receipt to the broadcast done to the webviews
			switch (message.receivedBroadcast) {
				case 'broadcastBlobReceivedByWebviews':
					console.log('FROM EVENTLISTENER for blob broadcast done to webview event.data: ', message);
					let blobified1 = document.getElementById(message.segmentId);
					// populate the segment from the extension to the webview
					blobified1.innerHTML = message.segmentHTML;
					switch (message.mutationToReceivingUndoStack) {
						case 'addObjectToUndoStack':
							undoStack.push(message.objectToAddOptionallyToUndoStack);
							break;
						case 'removeObjectFromUndoStack':
							const homeObj = undoStack[undoStack.length - 1];
							const receivedObj = message.objectToAddOptionallyToUndoStack;
							console.log("BOOGLIES!!!", 'receivedObj is :', receivedObj, 'and homeObj is :', homeObj);
							if ('cursor' in receivedObj){
								console.log("its a matching formatted object from 'removeObjectFromUndoStack'");
								undoStack.pop();
							} else { // The key as cursor was not found
								console.log("its a matching textchange object from 'removeObjectFromUndoStack'");
								undoStack.pop();
							}
							break;
						default:
							break;
						}
				case 'broadcastKeyPressReceivedByWebviews':
					console.log('FROM EVENTLISTENER for keyPress broadcast done to webview event.data: ', message);
					let blobified2 = document.getElementById(message.segmentId);
					// populate the segment from the extension to the webview
					blobified2.innerHTML = message.segmentHTML;
					break;
				default:
					break;
			}
		}, true);
	
		// window.addEventListener ('message', event => { 
		// 	const message = event.data;
			
		// }, true);

		// window.addEventListener ('message', event => { 
		// 	const message = event.data;
			
		// }, true);		
	
		// window.addEventListener ('message', event => { 
		// 	const message = event.data;
		// 	if (message.getDataFromDOM === 'grabWholeSplurgeFromWebview'){
		// 		const currentSplurgeElement = document.getElementById('splurge');
		// 		if (currentSplurgeElement) {
		// 			// Posting from webview to extension after having received the trigger from the extension
		// 				vscode.postMessage({ type: 'gotWholeSplurgeFromDOM', data: currentSplurgeElement.innerHTML});
		// 			} else {
		// 				console.log('Splurge element not found at the time of event.');
		// 		}
		// 	}		
		// }, true);

		// window.addEventListener('message', event => {
		// 	// We are now in the process of broadcasting from one webview to many via the extension middleman
		// 	const message = event.data;
			
		// }, true);
		
		// // The following is for receipt to the broadcast done to the webviews
		// window.addEventListener('message', event => {
		// 	const message = event.data;
			
		// }, true);

		// The following event listener fires whenever a keyboard key is pressed.
		splurgeContainer.addEventListener('input', (e) => {
			if (e.target.className = "segment") {
				processInput(e);
			}
			// Make sure we send an update to the extension from the webView every time a key is input.
			updateToExtUponKeyPress(e);
			
		}, true);
		
		splurgeContainer.addEventListener('click', (event) => {
			if (event.target.id !== "splurge" && event.target.className === "segment") {
				processMouseClick(event);
			}
		}, true);
	});	

	function updateToExtUponKeyPress(event){
		target = event.target;
		myID = target.id;
	
		const myTextContentHTML = target.innerHTML;

		// The following is to update the extension from the webview each time a key is pressed.
		vscode.postMessage({ 
			type: 'updateText',
			id: myID,
			segmentHTML: myTextContentHTML 
		});
		vscode.postMessage({
			type: 'sendToWebviewView',
			segmentHTML: myTextContentHTML
		});
	}

	function updateToExtUponSignificantChangeToBlob (mutationToReceivingUndoStack, objectToAddOptionallyToUndoStack, dynamicallyGrabbedBlobFromDOM) {			
		// The following is in order to update the extension from the webView each time a formatting occurs 
		// (bold, italics, underline), and the preceeding state of each time a significant text alteration 
		// to the grabbed blob occurs.  The preceeding state is passed within the objectToAddOptionallyToUndoStack
		// parameter, and the most updated blob id is passed within the paramter as dynamicallyGrabbedBlobFromDOM.
		if (mutationToReceivingUndoStack === 'addObjectToUndoStack' || mutationToReceivingUndoStack === 'removeObjectFromUndoStack') {
		} else {
			console.log("Argument error from updateToExtUponSignificantChangeToBlob.  1st arg received was :", mutationToReceivingUndoStack);
		}

		console.log('dynamicallyGrabbedBlobFromDOM from updateToExtUponSignificantChangeToBlob is :', dynamicallyGrabbedBlobFromDOM);
		// We pass two fields of information from the webview to the extension.
		if (dynamicallyGrabbedBlobFromDOM.id) {
				vscode.postMessage({ 
				type: 'updateBlob',
				id: dynamicallyGrabbedBlobFromDOM.id,
				segmentHTML: dynamicallyGrabbedBlobFromDOM.innerHTML,
				mutationToReceivingUndoStack: mutationToReceivingUndoStack,
				objectToAddOptionallyToUndoStack: objectToAddOptionallyToUndoStack
			});
			vscode.postMessage({
				type: 'sendToWebviewView',
				segmentHTML: dynamicallyGrabbedBlobFromDOM.innerHTML
			});
		}
	}

	function applyFormat(type) {

		// Get the element where the cursor is located
		const selection = document.getSelection();

		if (!selection.rangeCount) {
			theLastButtonPress.wasA = 'format';
			return;
		}

		// We encode a store of all the Ranges of a selection within a document for potential future
		// expandability, although this is probably never likely to be utilized.  In practice, we are dealing
		// with one Range only at a time, i.e. to Range object as ranges[0]. 
		let ranges = [];
		
		for (let i = 0; i < selection.rangeCount; i++) {
			ranges[i] = selection.getRangeAt(0);
		}

		/* Each item in the ranges array is now a range object representing one of the ranges in the current selection */

		let tag;
		switch (type) {
		case 'bold':
			tag = 'strong';
			break;
		case 'italic':
			tag = 'em';
			break;
		case 'underline':
			tag = 'u';
			break;
		default:
			tag = 'span';
		}

		// Select out only Range object with i = 0, as mentioned earlier in the above comment.
		// We use the range object in this function to find out where the user has clicked, and which input
		// blob has been entered. This is a clean way to work and is preferable than storing everything in a 
		// global variable, which, incidentally, the variable as globalStoredDivIdOfBlob does do. What we really need the 
		// range object for also, is to find out what text the user has highlighted, for cursor (caret) 
		// manipulation, and restoration upon the use to the button as undo. Think of this as a surgeon using a
		// scalpel, in comparison to a tree-surgeon using a chainsaw.  We won't, incidentally, utilize the 
		// variable as globalStoredDivIdOfBlob for manipulating DOM elements because the chainsaw breaks the UI.  That's good
		// to know, isn't it?
		const i = 0;
		
		const familyOfNodes = ranges[i].commonAncestorContainer.parentNode.childNodes;

		// Find the index of the text node within which we highlighted
	
		let index = -1;
		for (let k = 0; k < familyOfNodes.length; k++) {
			if (ranges[i].commonAncestorContainer === familyOfNodes[k] ) {
				index = k;
				break;
			}
		}

		if (!ranges[i].commonAncestorContainer.parentElement.nodeType === Node.ELEMENT_NODE) { theLastButtonPress.wasA = 'format'; return;}
		if (ranges[i].commonAncestorContainer.parentElement.childNodes[index].nodeName === 'STRONG') { theLastButtonPress.wasA = 'format'; return;}
		if (ranges[i].commonAncestorContainer.parentElement.childNodes[index].nodeName === 'U') { theLastButtonPress.wasA = 'format'; return;}
		if (ranges[i].commonAncestorContainer.parentElement.childNodes[index].nodeName === 'EM') {theLastButtonPress.wasA = 'format'; return;}

		if (ranges[i].commonAncestorContainer.parentNode.childNodes[index].nodeType === Node.TEXT_NODE) {
			const dynamicallyGrabbedBlob = ranges[i].commonAncestorContainer.parentNode;
			const dynamicallyGrabbedBlobID = ranges[i].commonAncestorContainer.parentNode.id;
			const dynamicallyGrabbedBlobHTML = ranges[i].commonAncestorContainer.parentNode.innerHTML;

			// exit the wider function if a selection of text crosses node boundaries, or crosses a <br>
			if (!selection.getComposedRanges()){ theLastButtonPress.wasA = 'format'; theLastButtonPress.wasA = 'format'; return; };

			const gottenNode = ranges[i].commonAncestorContainer.parentNode.childNodes[index];
			
			let gottenNodeText = gottenNode.textContent;
			
			const tagNode = document.createElement(tag);

			// Store a copy of the ranges's startOffSet and endOffset before the update to the DOM changes everything
			let myStartOffset = ranges[i].startOffset;
			let myEndOffset = ranges[i].endOffset; 

			if (myStartOffset === myEndOffset) {
				theLastButtonPress.wasA = 'format';
				return;
			}

			const formerString = gottenNodeText.slice(0, ranges[i].startOffset);
			const middleString = gottenNodeText.slice(ranges[i].startOffset, ranges[i].endOffset);
			let latterString = gottenNodeText.slice(ranges[i].endOffset);
			const newTextFormer = document.createTextNode(formerString);

			tagNode.textContent = middleString;

			const newTextLatter = document.createTextNode(latterString);
			
			// We use `dynamicallyGrabbedBlobHTML` here, not later, because we want to record on the undo stack, 
			// a record of what the item was, and not what it will have become after DOM manipulation. 
			
			// We ought to desist from communicating this value of  `dynamicallyGrabbedBlobHTML` via global 
			// variables in favour of subsequent delegated function calls within applyFormat, passing this data 
			// as a parameter to these delegated functions. 
			
			// We don't need to store the value as textContent within the following as it would be redundant information.
			const myObjectToPushToUndoStack = {
				id: dynamicallyGrabbedBlobID, 
				cursor: { 'startOffset': myStartOffset, 'endOffSet': myEndOffset, 'middleNewNodes': index + 1 }, 
				blobHTML: dynamicallyGrabbedBlobHTML
			};
			
			undoStack.push(myObjectToPushToUndoStack);

			ranges[i].commonAncestorContainer.parentNode.childNodes[index].replaceWith(newTextFormer, tagNode, newTextLatter);
			
			function myFunc(dynBlobID) {
				const anotherRestoreCursorApplyRange = document.createRange();
				let linkedTextNode = ranges[i].startContainer.lastChild;
				//children[dynamicallyGrabbedBlobID].childNodes[2];

				const halfway = Math.ceil(linkedTextNode.textContent.length / 2);
				const startOff = halfway;
				const endOff = halfway;
				anotherRestoreCursorApplyRange.setStart(linkedTextNode, startOff);
				anotherRestoreCursorApplyRange.setEnd(linkedTextNode, endOff);

				sel = document.getSelection();
				sel.removeAllRanges();
				sel.addRange(anotherRestoreCursorApplyRange);
			}

			requestAnimationFrame(() => {
				myFunc(dynamicallyGrabbedBlobID);
			});
			
			// We will need the following within processInput()
			theLastButtonPress.wasA = 'format';

			// Now we need to pass the following values globally to the function as processInput()
			globalLastGrabbedBlobFromDOM.id = ranges[i].commonAncestorContainer.parentNode.childNodes[dynamicallyGrabbedBlobID].id;
			globalLastGrabbedBlobFromDOM.innerHTML = ranges[i].commonAncestorContainer.parentNode.childNodes[dynamicallyGrabbedBlobID].innerHTML;
			globalLastGrabbedBlobFromDOM.textContent = ranges[i].commonAncestorContainer.parentNode.childNodes[dynamicallyGrabbedBlobID].textContent;


			// Make sure that the update to the DOM is transmitted from webview to extension ever time we 
			// invoke this command.
			updateToExtUponSignificantChangeToBlob('addObjectToUndoStack', myObjectToPushToUndoStack, dynamicallyGrabbedBlob);
			console.log('undoStack from applyFormat is :', undoStack); 
		}		
	}

	const processButtonClick = function(args) {
		// message.command is the args object from package.json

			let useThisButtonId = '';
			switch(args) {
			case 'boldButtonClick':
				useThisButtonId = 'boldBtn';
				break;
			case 'italicButtonClick':
				useThisButtonId = 'italicBtn';
				break;
			case 'underlineButtonClick':
				useThisButtonId = 'underlineBtn';
				break;
			case 'undoButtonClick':
				useThisButtonId = 'undoBtn';
				break;
			case 'performScrubTheBlob':
				useThisButtonId = 'scrubberBtn';
				break;
			default:
				useThisButtonId = 'defaultBtn';
			}
				document.getElementById(useThisButtonId).click(); // Simulate button click
		
	};

	const processMouseClick = function (event) {	 
		let target = event.target;
		
		const testing = true;
		
		if (testing) {
			let selection = window.getSelection();
			console.log('from process mouse click :', {
				detail: event.detail,
				clickCount: event.detail,
				text: selection.toString(),
				anchorNode: selection.anchorNode,
				anchorOffset: selection.anchorOffset,
				focusNode: selection.focusNode,
				focusOffset: selection.focusOffset,
				rangeCount: selection.rangeCount,
				id: event.target.id
			});

		}

		// globalClickBlobId is global, as is globalLastGrabbedBlobFromDOM which being a string is passed by value.
		// We can use this fact to reconstruct an HTMLELement in the function updatetoExtUponSignificantChangeToBlob.

		// This is needed within scrubTheBlob()
		globalClickBlobId = target.id;
		// Here we store this global variable to persist it in the webview 
		localStorage.setItem('globalClickBlobId', JSON.stringify(globalClickBlobId));

		let localGrabbedBlobFromDom = document.getElementById(event.target.id);
		
		// The globalLastGrabbedBlobFromDOM global varible is used to commmunicate information to the function as 
		// updateToExtUponSignificantChangeToBlob and scrubTheBlob()
		if (localGrabbedBlobFromDom.className === "segment") {
			globalLastGrabbedBlobFromDOM.id = localGrabbedBlobFromDom.id;
			globalLastGrabbedBlobFromDOM.textContent = localGrabbedBlobFromDom.textContent;	
			globalLastGrabbedBlobFromDOM.innerHTML = localGrabbedBlobFromDom.innerHTML;
		}
	};

		// The function as processInput is fired whenever a key is pressed on the keyboard
		processInput = function (event) {
			
			const localInputDivIdOfBlob = event.target.id;

			let myLocalGrabbedBlobFromDom = document.getElementById(localInputDivIdOfBlob);

			// The following is required for if the sequence of events should be all within the same blob:  bold, then text-change,
			// then scrubber, then another text change without changing the textfocus area; then to circumvent a subsquent Undo button
			// press eliminating both the textchanges in one swoop (which would not be the correct order of things), we store the text 
			// change that we have rewinded until, upon the undoStack and continue with our processing hereafter.  
			if (theLastButtonPress.wasA === 'scrubber' && myLocalGrabbedBlobFromDom.id === globalLastGrabbedBlobFromDOM.id) {
				undoStack.push({
					id: globalLastGrabbedBlobFromDOM.id,
					blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
					textContent: globalLastGrabbedBlobFromDOM.textContent
				});
				return;
			}
					
			// globalLastGrabbedBlobFromDOM will always track the segment location which has been clicked within --- 
			// see `processMouseClick()`.

			// The following occurs if the first text change occurs upon a virgin undoStack.  This is a special case when
			// undoStack.length === 0, because hereby we have either never clicked upon an element with the mouse before when
			// theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement === true, or we have rewound the undoStack 
			// sufficiently by pressing the undo button until theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement === false,
			// or we have rewound the undoStack further beyond this point until theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement === true, again.
			if (undoStack.length === 0){
				if (theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement === true) {

					let useThisButtonCase;	
					
					// We are checking here for one of more keyboard inputted '\n' characters upon a virgin undoStack 
					for (let m = 0; m < event.target.childNodes.length; m++) {
							if (undoStack.length === 0 && event.target.childNodes[m].nodeType === Node.ELEMENT_NODE && event.target.childNodes[m].nodeName === 'BR') {
							// undoStack.length will no longer 0 after this subsequent undoStack.push()
							undoStack.push({
								id: globalLastGrabbedBlobFromDOM.id,
								blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
								textContent: globalLastGrabbedBlobFromDOM.textContent
							});	
		
							// This is to prevent the default from firing in the switch statement later within processInput.
							// We create the scenario as 'specialCase' because to have set to 'keyboardInput' would be a hack 
							// because it our scenario the very first character input within the very first div entered could be a
							// '\n', which we are covering as an edge case  
							useThisButtonCase = 'specialCase';
		
							// broadcast to all other upon webviews this change done to the undoStack
							updateToExtUponSignificantChangeToBlob('addObjectToUndoStack', {
								id: globalLastGrabbedBlobFromDOM.id,
								blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
								textContent: globalLastGrabbedBlobFromDOM.textContent
								}, myLocalGrabbedBlobFromDom);
		
							break;
						}
					}
					// The intent here is that if the enter has not hit return within the blob when undoStack.length === 0, then 
					// we still need to put the original of the blob onto the undoStack as its first element
					if (!useThisButtonCase) { // There were no manually entered '\n' characters in the blob
						undoStack.push({
							id: globalLastGrabbedBlobFromDOM.id,
							blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
							textContent: globalLastGrabbedBlobFromDOM.textContent
						});	
						useThisButtonCase = 'specialCase';
		
						// broadcast to all other open webviews this change done to the undoStack
						updateToExtUponSignificantChangeToBlob('addObjectToUndoStack', {
							id: globalLastGrabbedBlobFromDOM.id,
							blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
							textContent: globalLastGrabbedBlobFromDOM.textContent
							}, myLocalGrabbedBlobFromDom);
					}
		
					// Execution always continues here irregardless of whether in innerBlock was escaped from, or ran to completion.
		
					// We will need `theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement` to determine what happened last time 
					// when undoing text within processOnUndoButton(). If so (i.e. if the user has done this), then this is a re-occurence.  
					// The default value applied at the start of this file indicates what happens when the webview is freshly loaded, 
					// i.e. when the direction as `theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement = true`, which we reset now.
					theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement = true;
					if (useThisButtonCase) { 
						theLastButtonPress.wasA =  useThisButtonCase; 
					} else {
						theLastButtonPress.wasA = 'keyboardInput';	
					}
					// Now update the global variable as globalStoredDivIdOfBlob in order to perform this test the next time
					globalStoredDivIdOfBlob = localInputDivIdOfBlob;
		
					console.log('undoStack from processInput special case is :', undoStack);
					return;

				} else { // theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement === false
					
					// The following occurs upon the scenario whereby the undoStack is empty and the previous event had been the Undo Button press
					console.log("this is the business when undoStack.length is :", undoStack.length,  "theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement :", theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement);

					// Make sure that we record the state prior that this keyboard input on to our undoStack
					undoStack.push({
							id: globalLastGrabbedBlobFromDOM.id,
							blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
							textContent: globalLastGrabbedBlobFromDOM.textContent
						});	

					// Now broadcast to all other open webviews this change done to the undoStack
					updateToExtUponSignificantChangeToBlob('addObjectToUndoStack', {
						id: globalLastGrabbedBlobFromDOM.id,
						blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
						textContent: globalLastGrabbedBlobFromDOM.textContent
						}, myLocalGrabbedBlobFromDom);
					
					// Reverse the direction of the arrow as 'theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement' 
					// which was set by processOnUndoButton()
					theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement = true;

					// Correctly claim the last thing pressed was a keyboardInput
					theLastButtonPress.wasA = 'keyboardInput';

					// Now update the global variable as globalStoredDivIdOfBlob in order to perform this test the next time
					globalStoredDivIdOfBlob = localInputDivIdOfBlob;
					return;
				}
			}
			
			// Otherwise/else undoStack is not empty, i.e. undoStack.length is 1 or greater.
			// Condition upon whether the user has selected a new segment after inputting as many keys as she likes into the old one
			if (globalStoredDivIdOfBlob === myLocalGrabbedBlobFromDom.id) {  // Match. 
				// This is the case for when we typed 2 or more characters into an input box.
					if (theLastButtonPress.wasA === 'format') {
					console.log("last button format detected is yes.");
					undoStack.push({
						id: globalLastGrabbedBlobFromDOM.id,
						blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
						textContent: globalLastGrabbedBlobFromDOM.textContent
						});
						theLastButtonPress.wasA = 'keyboardInput';
					}
			} else {
				// No match, i.e. we have moved to another box, or erstwhile in the previous postive case, we have continued typing 
				// in towards the same box after a format button.  NOTE THAT THE FIRST TIME THROUGH THIS CONDITION FIRES BECAUSE THE 
				// CONDITION ONLY BECOMES INVALIDATED AT THE END OF processInput() when 
				// we do "globalStoredDivIdOfBlob = localInputDivIdOfBlob".
				switch (theLastButtonPress.wasA) {
					// The following is for if we did a format change prior and immediately followed it by an input keyboard event
					// within the same blob, without having clicked upon the mouse anywhere
					case 'format':
						console.log("last button format detected is yes.");
						undoStack.push({
							id: globalLastGrabbedBlobFromDOM.id,
							blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
							textContent: globalLastGrabbedBlobFromDOM.textContent
							});
						theLastButtonPress.wasA = 'keyboardInput';	
						break;

					// Here, we are relying upon the values of globalLastGrabbedBlobFromDOM which were set by processMouseClick()
					case 'keyboardInput':
						undoStack.push({
							id: globalLastGrabbedBlobFromDOM.id,
							blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
							textContent: globalLastGrabbedBlobFromDOM.textContent
							});
						theLastButtonPress.wasA = 'keyboardInput';
						break;

					case 'scrubber':
						undoStack.push({
							id: globalLastGrabbedBlobFromDOM.id,
							blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
							textContent: globalLastGrabbedBlobFromDOM.textContent
							});
						theLastButtonPress.wasA = 'keyboardInput';
						break;
					
					case 'specialCase':
						console.log("Special case");
						undoStack.push({
							id: globalLastGrabbedBlobFromDOM.id,
							blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
							textContent: globalLastGrabbedBlobFromDOM.textContent
							});
						theLastButtonPress.wasA = 'keyboardInput';
						break;

					// otherwise, our previous input was a mouse click into a different blob
					default:
						undoStack.push({
							id: myLocalGrabbedBlobFromDom.id,
							blobHTML: myLocalGrabbedBlobFromDom.innerHTML,
							textContent: myLocalGrabbedBlobFromDom.textContent
							});
						theLastButtonPress.wasA = 'keyboardInput';
						break;
				}
				console.log("we are firing our new addition to undostack via updateToExtUponSignificantChangeToBlob");
				updateToExtUponSignificantChangeToBlob('addObjectToUndoStack', {
								id: globalLastGrabbedBlobFromDOM.id,
								blobHTML: globalLastGrabbedBlobFromDOM.innerHTML,
								textContent: globalLastGrabbedBlobFromDOM.textContent
								}, myLocalGrabbedBlobFromDom);
			}
				

			console.log('undoStack from end of processInput is :', undoStack);
			// Now update the global variable as globalStoredDivIdOfBlob in order to perform this test the next time
			globalStoredDivIdOfBlob = localInputDivIdOfBlob;
			theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement = true;
			
		};

	function addSegmentToSplurge(mytext, id) {
		const segment = document.createElement('div');
		segment.contentEditable="true";
		segment.className = 'segment';
		segment.id = id;
		segment.innerHTML = mytext;
		//console.log("ADDING SEGMENT TO SPLURGE :", segment);
		splurgeContainer.appendChild(segment);
	}
	

	function applyChangeButton () {
		// Get a reference to the container div
		const grabbedAgain = document.getElementById('splurge');
		const grabbedButton = document.getElementById('changeBtn');
		if (!changedView){
		// Get all inner divs
		const innerDivs = grabbedAgain.getElementsByTagName('div');
		// Loop through each inner div and add the class
		for (let i = 0; i < innerDivs.length; i++) {
			innerDivs[i].classList.add('no-decoration'); // Add the class
			};
		grabbedButton.textContent='Go back';
		changedView=true;
		} else {
		// Get all inner divs
		const innerDivs = grabbedAgain.getElementsByTagName('div');
		// Loop through each inner div and add the class
		for (let i = 0; i < innerDivs.length; i++) {
			innerDivs[i].classList.remove('no-decoration'); // Add the class
			};
		grabbedButton.textContent='Toggle';
		changedView=false;	
		}
	}

	function processOnUndoButton () {
		let mostRecentFromStack;
		let grabbedBlobByIdFromDOM;
		// As we, in this function, are traversing down the stack in a reverse direction (i.e. towards 0), our logic goes: 
		// examine ... undoStack[2], undoStack[1], undoStack[0]
		if (undoStack.length >= 1) { 
			// undoStack.length === 1, corresponds to a final position of undoStack[0], and
			// undoStack.length === 2, corresponds to a final position of undoStack[1], etc.
			// So here we have at least one item upon the undoStack

			mostRecentFromStack = undoStack.pop();

			grabbedBlobByIdFromDOM = document.getElementById(mostRecentFromStack.id);
			// Logic is for smooth user experience depending upon where they left off when undo was pressed
			if (mostRecentFromStack.cursor) {	
				// if the last on stack was from a formatting alteration
				performUndoEventFormat(mostRecentFromStack, grabbedBlobByIdFromDOM);
			} else {
				// the last on stack is from a text alteration change		
				performUndoEventTextChange(mostRecentFromStack, grabbedBlobByIdFromDOM);
			}

			// We need to set the values of globalLastGrabbedBlobFromDOM so that when an UndoButton press occurs and 
			// the user subequently continues to press keys on the keyboard, without having clicked the mouse, the 
			// processInput() function will continue to work  		
			globalLastGrabbedBlobFromDOM.id = grabbedBlobByIdFromDOM.id;
			globalLastGrabbedBlobFromDOM.textContent = grabbedBlobByIdFromDOM.textContent;	
			globalLastGrabbedBlobFromDOM.innerHTML = grabbedBlobByIdFromDOM.innerHTML;
			theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement = false; 

		} else { // Here, undoStack.length === 0 
			console.log('Bureaucracy from processOnUndoButton stacklength :', undoStack.length, 'theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement is :', theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement); 
			// If 'theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement === false' 
			// then the undoStack has been used before and now only has one element on it remaining. 
			// The following occurs if the user has clicked undo button so many times that the undoStack has been used before 
			// and now only has one element on it remaining. The intent is to allow the user subsequently to type within the 
			// same blob div, i.e. when a 
			// performUndoEventFormat() occurs upon an empty undoStack. But it won't occur upon the increment-the-stack direction
			if (theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement === false) {
				theLastKnownEventToHaveOccurredUponTheUndoStack.wasAnIncrement = true;
			}
		}

		// Make sure we update extension from the webview.
		if (mostRecentFromStack){
			updateToExtUponSignificantChangeToBlob('removeObjectFromUndoStack', mostRecentFromStack, grabbedBlobByIdFromDOM);
		}
		console.log('undoStack from processOnUndoButton is :', undoStack);
	}

	function performUndoEventFormat (mostRecentFromUndoStack, grabbedBlobByIdFromDOM) {
			// This reverses a formatting change like bold, or underline
		
			// The following replaces a [textNode, tagElement, textNode] by a conglomerated textNode called newlyCreatedTotalTextNode 
			const whichCurrentNode = mostRecentFromUndoStack.cursor.middleNewNodes;
			console.log('grabbedBlobByIdFromDOM.childNodes are ', grabbedBlobByIdFromDOM.childNodes);
			const keptFormerText = grabbedBlobByIdFromDOM.childNodes[whichCurrentNode - 1].textContent;
			const keptInnerTextContent = grabbedBlobByIdFromDOM.childNodes[whichCurrentNode].textContent;
			const keptLatterText = grabbedBlobByIdFromDOM.childNodes[whichCurrentNode + 1].textContent;
			const newlyCreatedTotalTextNode = document.createTextNode(keptFormerText + keptInnerTextContent + keptLatterText);
			const nodeToBeReplaced = grabbedBlobByIdFromDOM.childNodes[whichCurrentNode - 1];
			nodeToBeReplaced.replaceWith(newlyCreatedTotalTextNode);
			grabbedBlobByIdFromDOM.childNodes[whichCurrentNode].remove();
			grabbedBlobByIdFromDOM.childNodes[whichCurrentNode].remove();
			console.log('From performUndoEventFormat grabbedBlobByIdFromDOM after it being updated is: ', newlyCreatedTotalTextNode);

			// Call restoreCursor to which function we pass the grabbed DOM element as div
			restoreCursorFromPerformUndoEventFormat(mostRecentFromUndoStack, grabbedBlobByIdFromDOM, newlyCreatedTotalTextNode);
		}

	// Restore the cursor position
	function restoreCursorFromPerformUndoEventFormat(mostRecentItemfromStack, grabbedBlobByIdFromDOM, newlyCreatedTotalTextNode) {
		
			const myDivNumberFromUndoStack = mostRecentItemfromStack.id;
			const cursorState = mostRecentItemfromStack.cursor;
			
			// Clear any existing selection and apply the new range
			// Create a new range object
			requestAnimationFrame(() => {
				grabbedBlobByIdFromDOM.focus();
				const restoreCursorUndoRange = document.createRange();
				restoreCursorUndoRange.setStart(newlyCreatedTotalTextNode, mostRecentItemfromStack.cursor.startOffset);
				restoreCursorUndoRange.setEnd(newlyCreatedTotalTextNode, mostRecentItemfromStack.cursor.endOffSet);
				
				const mySelection = window.getSelection();
				mySelection.removeAllRanges();
				mySelection.addRange(restoreCursorUndoRange);
			});

	}

	function performUndoEventTextChange (mostRecentItemFromStack, grabbedBlobByIdFromDOM) {

			grabbedBlobByIdFromDOM.innerHTML = mostRecentItemFromStack.blobHTML;

			if (globalDebugModeSet) {
				console.log('document.getElementById(mostRecentItemFromStack.id).childNodes from performUndoEventTextChange AFTER innerHTML operations', document.getElementById(mostRecentItemFromStack.id).childNodes);
				}


			requestAnimationFrame(() => {
				grabbedBlobByIdFromDOM.focus();
				const anotherRestoreCursorUndoRange = document.createRange();
				let putCursorHere;
				if (mostRecentItemFromStack.length % 2 === 0) {
						putCursorHere = Math.floor(mostRecentItemFromStack.length / 2);
					} else { 
						putCursorHere = Math.floor(mostRecentItemFromStack.length / 2) + 1;
				}

				const familyOfNodes = document.getElementById(mostRecentItemFromStack.id).childNodes;
				let familyOfNodesLength = familyOfNodes.length;
				let currentTotalStringLength = 0; 
				
				let index = -1;
				for (let k = 0 ; (k < familyOfNodesLength) && (currentTotalStringLength <= putCursorHere) ;  k++) {
					if (familyOfNodes[k].nodeType === Node.ELEMENT_NODE || familyOfNodes[k].nodeType === Node.TEXT_NODE) {
						console.log('currentlength, putCursorHere, childNode ,', currentTotalStringLength, putCursorHere, familyOfNodes[k]);
						currentTotalStringLength += familyOfNodes[k].textContent.length;
						index = k;
					}
				} 

				let remainder;
				if (index > 0){
					remainder = currentTotalStringLength - putCursorHere;
				} else {
					remainder = putCursorHere;
				}


				if (index !== -1) {
					switch (familyOfNodes[index].nodeType) {
						case Node.TEXT_NODE || Node.ELEMENT_NODE:
							if (remainder === 0) {
								const extraChars = Math.ceil(familyOfNodes[k].textContent.length /2);
								anotherRestoreCursorUndoRange.setStart(familyOfNodes[index], extraChars);
								anotherRestoreCursorUndoRange.setEnd(familyOfNodes[index], extraChars);
							} else {
								const extraChars = Math.ceil(remainder / 2);
								anotherRestoreCursorUndoRange.setStart(familyOfNodes[index], extraChars);
								anotherRestoreCursorUndoRange.setEnd(familyOfNodes[index], extraChars);
							}
							break;
						default:
							console.log('Weird node type not recognised in performUndoEventTextChange!');
					}
				}
				
				const mySelection = window.getSelection();
				mySelection.removeAllRanges();
				mySelection.addRange(anotherRestoreCursorUndoRange);	
			});
		}

		function scrubTheBlob (event) {

			const theGrabbedBlobFromDOM = splurgeContainer.children[globalClickBlobId];

			console.log('the grabbed child from scrubTheBlob is:', theGrabbedBlobFromDOM);
			const thePriorInnerHTML = theGrabbedBlobFromDOM.innerHTML;
			// console.log('theHTML prior is:', theInnerHTML);
			const thePriorTextContent = theGrabbedBlobFromDOM.textContent;
			
			if (false) {
				undoStack.push({
					id: theGrabbedBlobFromDOM.id,
					blobHTML: theInnerHTML,
					textContent: theTextContent
				});
			}
			
			undoStack.push({
				id: theGrabbedBlobFromDOM.id,
				blobHTML: thePriorInnerHTML,
				textContent: thePriorTextContent
			});

			theInnerHTML = thePriorInnerHTML.replace(/<(\/?(?:br|strong|em|u)\b)>/gi, '');
			theGrabbedBlobFromDOM.innerHTML = theInnerHTML;
			// Set the following to be utilized in decision making by processInput()
			theLastButtonPress.wasA = 'scrubber';

		}

		// The following function was added late in the day, for revision 2.0.0
		// It ensures that there can only ever be one consecutive \u200c in the DOM after a \u003c
		// Otherwise the invisible \u200c grows longer and longer in the ground truth json upon 
		// every "export to all formats".
		function processSplurgeDivs() {
			let lastChild = splurgeContainer.lastChild;
			for (const child of lastChild.childNodes) {
				if (child.nodeType === Node.TEXT_NODE) {
					child.data = child.data.replace(/\u200c/g, '');
				}
			}	
			
		}

		if (splurgeContainer) {
			// Run immediately in case divs are already there
			if (splurgeContainer.children.length > 0) {
				processSplurgeDivs();
			}

			// Also watch for any divs added later
			const observer = new MutationObserver(() => {
				// console.log('splurgeContainer length is:', splurgeContainer.children.length);
				processSplurgeDivs();
			});
			
			observer.observe(splurgeContainer, { childList: true });
		}

}());
