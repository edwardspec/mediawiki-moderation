/*
	Fire "postEdit" hook to show "moderation-edit-queued" to the user.
*/

( function () {
	'use strict';

	const isMobile = ( mw.config.get( 'skin' ) === 'minerva' ),
		containerSel = '.postedit-container, .mw-notification-tag-modqueued';

	mw.moderation = mw.moderation || {};

	/**
	 * Display mobile/desktop version of postedit notification.
	 *
	 * @param {jQuery} $div
	 * @return {jQuery.Promise}
	 */
	function show( $div ) {
		const $d = $.Deferred(),
			module = ( isMobile ? 'ext.moderation.mf.notify' : 'ext.moderation.notify.desktop' );

		mw.loader.using( module, () => {
			mw.moderation.notifyCb( $div, () => {
				$d.resolve();
			} );
		} );

		return $d;
	}

	/**
	 * Get edit URL of the current page.
	 *
	 * @return {string}
	 */
	function getEditUrl() {
		const returnto = new URL( location.href ).searchParams.get( 'returnto' );
		if ( returnto ) {
			/* Custom edit form requested, e.g. Special:FormEdit
				or ?action=formedit from Extension:PageForms */
			return mw.util.getUrl.apply( null, JSON.parse( returnto ) );
		}

		const q = {};
		if ( !isMobile && mw.cookie.get( 'VEE', '' ) === 'visualeditor' ) {
			q.veaction = 'edit';
		} else {
			q.action = 'edit';
		}

		let title = null;
		if ( mw.config.get( 'wgIsMainPage' ) && document.referrer ) {
			// In some situations MobileFrontend redirects the user to /w/index.php without a title,
			// in which case we must determine the title from the Referrer.

			title = new URL( document.referrer ).searchParams.get( 'title' ) || null;
		}

		return mw.util.getUrl( title, q );
	}

	/**
	 * Show "your edit was queued for moderation" to user.
	 * May be called from [ext.moderation.ajaxhook.js].
	 *
	 * @param {Object|undefined} options
	 */
	mw.moderation.notifyQueued = function ( options ) {
		if ( !options ) {
			options = {};
		}

		if ( $( containerSel ).length ) {
			/* User quickly clicked Submit several times in VisualEditor, etc.
				Don't show the dialog twice.
			*/
			return;
		}

		const $div = $( '<div>' ).attr( 'id', 'postedit-modqueued' );

		/* "Pending review" icon */
		$div.append( $( '<div>' )
			.attr( 'id', 'pending-review' )
			.text( mw.msg( 'moderation-pending-review' ) ) );

		/* "Success: your edit has been sent to moderation" */
		$div.append( $( '<div>' ).addClass( 'plainlinks' ).append(
			mw.message(
				'moderation-edit-queued',
				getEditUrl()
			).parse()
		) );

		/* "To skip moderation in the future, please sign up" */
		if ( mw.user.isAnon() || mw.user.isTemp() ) {
			$div.append( $( '<p>' ).append(
				mw.message( 'moderation-suggest-signup' ).parse()
			) );
		}

		show( $div ).then( () => {
			/* Remove the cookie from [ext.moderation.ajaxhook.js] */
			mw.cookie.set( 'modqueued', null, { path: '/' } );

			/* If requested, display HTML of this queued edit */
			if ( options.showParsed ) {
				const api = new mw.Api();
				api.get( {
					action: 'query',
					prop: 'moderationpreload',
					mptitle: mw.config.get( 'wgPageName' ),
					mpmode: 'parsed'
				} ).then( ( ret ) => {
					const parsed = ret.query.moderationpreload.parsed;
					if ( parsed ) {
						const $div2 = $( '<div>' ).html( parsed.text );
						mw.hook( 'wikipage.content' ).fire(
							$( '#mw-content-text' ).empty().append( $div2 )
						);

						$( '#catlinks' ).html( parsed.categorieshtml );
					}
				} );
			}
		} );
	};

	const justQueued = (
		/* 1. From the normal edit form: redirect contains ?modqueued=1 */
		mw.util.getParamValue( 'modqueued' ) === '1' ||
		/* 2. From [ext.moderation.ajaxhook.js]: page was edited via API */
		mw.cookie.get( 'modqueued' ) === '1'
	);

	if ( justQueued && ( mw.config.get( 'wgAction' ) === 'view' ) ) {
		mw.moderation.notifyQueued();
	}

}() );
