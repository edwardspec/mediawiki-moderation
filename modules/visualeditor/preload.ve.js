/*
	This code handles Preload for VisualEditor.

	When JavaScript-based editors load the main <textarea>
	(their analogue of #wpTextbox1 in index.php?action=edit),
	they ignore Preload hooks like onEditFormInitialText, so if this user
	has a pending change, it won't be preloaded at all.
*/

( function () {
	'use strict';

	const api = new mw.Api();
	let preloadedSummary = '';

	/**
	 * Make an API query to prop=moderationpreload. Remembers preloadedSummary if successful.
	 *
	 * @param {string} pageName
	 * @return {jQuery.Promise<Object>} Promise that resolves into API response.
	 */
	function apiPreload( pageName ) {
		return api.post( {
			action: 'query',
			prop: 'moderationpreload',
			mptitle: pageName,
			mpmode: 'wikitext'
		} ).then( ( data ) => {
			preloadedSummary = data.query.moderationpreload.comment || '';
			return data;
		} );
	}

	/* Supply VisualEditor with preloaded pending edit, if there is one */
	mw.loader.using( 'ext.visualEditor.targetLoader', () => {
		const funcName = 'requestParsoidData';
		const oldFunc = mw.libs.ve.targetLoader[ funcName ];

		/* Override requestParsoidData() method */
		mw.libs.ve.targetLoader[ funcName ] = function ( pageName, options ) {

			/*
				useDefault() - call the original (unmodified) method from mw.libs.ve.
				Example:
				return useDefault( "no change is awaiting moderation, so nothing to preload!" );
			*/
			const self = this,
				params = arguments;

			function useDefault( reason ) {
				console.log( 'Moderation: not preloading: ' + reason );

				return oldFunc.apply( self, params );
			}

			if ( options.oldId !== undefined && isNaN( options.oldId ) ) {
				// Imperfect workaround: preload only edit summary, not the text.
				options.oldId = 0;
				apiPreload( pageName );

				return useDefault( 'can\'t preload creation of new pages in VE for MW 1.40+, but local storage of VE should handle this' );
			}

			/* If user is editing some older revision,
				then preloading is not needed here */
			if ( options.oldId !== undefined &&
				options.oldId !== mw.config.get( 'wgCurRevisionId' )
			) {
				return useDefault( 'user is editing an older revision' );
			}

			if ( options.wikitext !== undefined ) {
				return useDefault(
					'requestParsoidData() is parsing custom wikitext, not the current revision' );
			}

			/* We need to get the following information:
				1) response from action=query&prop=moderationpreload
				(i.e. wikitext of pending change, if it exists)

				2) response from ?action=visualeditor&paction=metadata
				(i.e. everything except parsed HTML)

				3) response from ?action=visualeditor&paction=parsefragment,
				which will transform (1) into the parsed HTML.

				After that, we insert this parsed HTML into (2),
				and return it as the result of requestPageData().
			*/
			return apiPreload( pageName ).then( ( data ) => {
				const wikitext = data.query.moderationpreload.wikitext;
				if ( !wikitext ) {
					/* Nothing to preload.
						Call the original requestPageData() from VisualEditor. */
					return useDefault( 'no pending change found' );
				}

				/* (2) Get metadata */
				const qMetadata = {
					action: 'visualeditor',
					paction: 'metadata', // Ask for everything except parsed HTML
					page: pageName,
					uselang: mw.config.get( 'wgUserLanguage' )
				};
				const promiseMetadata = api.get( qMetadata ).then();

				/* (3) Get HTML */
				const qParseFragment = {
					action: 'visualeditor',
					paction: 'parsefragment', // Convert wikitext into HTML
					page: pageName,
					wikitext: wikitext // Just preloaded from moderationpreload API
				};
				const promiseParseFragment = api.post( qParseFragment ).then();

				/* When both (2) and (3) are completed, combine their results and return */
				return $.when( promiseMetadata, promiseParseFragment )
					.then( ( metadata, parsefragment ) => {

						const ret = metadata[ 0 ];
						const ret2 = parsefragment[ 0 ];

						if ( ret.visualeditor && ret2.visualeditor ) {
							const content = ret2.visualeditor.content;
							const about = new mw.Title( 'Special:Redirect/revision/' + mw.config.get( 'wgCurRevisionId' ) ).getUrl();

							ret.visualeditor.content = '<html about="' + about + '"><body>' + content + '</body></html>';
						}

						ret.visualeditor.canEdit = true;

						// Return metadata + HTML (like api.php?action=visualeditor&paction=parse)
						return ret;

					} ).promise();

			} ).promise();
		};
	} );

	/* Supply VisualEditor with preloaded summary.
		NOTE: we can't simply create #wpSummary (which causes VE to use
		its contents as initialEditSummary), because initialEditSummary
		is lost when editing a section (in restoreEditSection()).
	*/
	mw.hook( 've.saveDialog.stateChanged' ).add( () => {
		const saveDialog = ve.init.target.saveDialog;
		if ( !saveDialog ) {
			return;
		}

		saveDialog.setupDeferred.then( () => {
			const oldSummary = saveDialog.editSummaryInput.getValue();
			if ( oldSummary.replace( /\s*\/\*.*\*\/\s*/, '' ) === '' ) {
				// Either this summary is empty, or this is an
				// automatic edit summary like this: /* SectionName */
				// We can safely replace it with preloaded summary.

				saveDialog.editSummaryInput.setValue( preloadedSummary );
			}
		} );
	} );
}() );
