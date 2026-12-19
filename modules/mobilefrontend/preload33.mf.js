/*
	This code handles Preload for MobileFrontend for MediaWiki 1.33+.

	We detect situation when MobileFrontend queries [api.php?action=query&prop=revisions],
	add prop=moderationpreload into this API query, and then modify the response,
	thus making MobileFrontend think that there is a +1 additional revision
	(which contains the same text/summary as this user's change that still awaits Moderation)
*/

( function () {
	'use strict';

	// This hook is called by [ext.moderation.ajaxhook.js] (in beforeSend() callback of $.ajax)
	mw.hook( 'ajaxhook.beforeSend' ).add( ( jqXHR, settings ) => {
		const requestUrl = new URL( settings.url, location.href ),
			q = requestUrl.searchParams;

		// Is this a "load latest revision" query?
		const prop = q.get( 'prop' );
		if ( !prop ||
			q.get( 'action' ) !== 'query' ||
			q.get( 'format' ) !== 'json' ||
			q.get( 'formatversion' ) !== '2'
		) {
			return; // Unrelated API query
		}

		if ( !prop.split( '|' ).includes( 'revisions' ) ) {
			return; // Not a "load latest revision" query
		}

		// Tell API to look for a pending change (if any)
		q.set( 'prop', prop + '|moderationpreload' );
		q.set( 'mptitle', q.get( 'titles' ) );

		const section = q.get( 'rvsection' );
		// eslint-disable-next-line no-jquery/no-is-numeric
		if ( $.isNumeric( section ) ) { // Only one section is needed
			q.set( 'mpsection', section );
		}

		// Modify the URL of this Ajax request
		settings.url = requestUrl.toString();
	} );

	// This hook is called by [ext.moderation.ajaxhook.js] (in dataFilter() callback of $.ajax)
	mw.hook( 'ajaxhook.rewriteAjaxResponse' ).add( ( query, ret ) => {
		if ( !ret.query || !ret.query.pages || !ret.query.moderationpreload ) {
			return; // Unrelated API query
		}

		if ( 'missing' in ret.query.moderationpreload ) {
			return; // There is no pending revision (nothing to preload)
		}

		if ( !ret.query.pages[ 0 ].revisions ) {
			// Page doesn't exist yet (non-automoderated user is creating it)
			ret.query.pages[ 0 ].revisions = [ {
				timestamp: new Date().toISOString(), // Fake timestamp (irrelevant)
				contentformat: 'text/x-wiki',
				contentmodel: 'wikitext'
			} ];
			delete ret.query.pages[ 0 ].missing;
		}

		ret.query.pages[ 0 ].revisions[ 0 ].content = ret.query.moderationpreload.wikitext;
		ret.modified = true; // Notify rewriteAjaxResponse() that rewrite is needed

		// Preload the summary.
		// NOTE: MobileFrontend always adds /* SectionName */ when
		// saving an edit. This can result in ugly summaries,
		// e.g. "/* Section 1 */ /* Section 3 */ /* Section 6 */ fix typo".
		// To avoid that, we simply remove /* SectionName */
		// from the preloaded edit comment.
		mw.hook( 'mobileFrontend.editorOpened' ).add( () => {
			let summary = ret.query.moderationpreload.comment;
			summary = summary.replace( /\s*\/\*.*\*\/\s*/g, '' );

			$( '.summary, .summary-input textarea' ).val( summary );
		} );
	} );

}() );
