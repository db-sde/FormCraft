/**
 * The "Haikuform form" block in the editor. Plain JavaScript on
 * WordPress's own packages, so it needs no build step.
 *
 * @package Haikuform
 */
( function ( wp ) {
	'use strict';

	var el = wp.element.createElement;
	var Fragment = wp.element.Fragment;
	var useState = wp.element.useState;
	var useEffect = wp.element.useEffect;
	var __ = wp.i18n.__;
	var sprintf = wp.i18n.sprintf;
	var be = wp.blockEditor;
	var c = wp.components;

	var data = window.haikuformBlock || {};
	var defaults = data.defaults || {};
	var appOrigin = data.appOrigin || '';
	var formHosts = data.formHosts || [];

	var TYPES = [
		[ 'inline', __( 'Inline', 'haikuform' ) ],
		[ 'popup', __( 'Popup', 'haikuform' ) ],
		[ 'slider', __( 'Slide-in', 'haikuform' ) ],
		[ 'side_tab', __( 'Side tab', 'haikuform' ) ],
		[ 'full_page', __( 'Full page', 'haikuform' ) ],
		[ 'button', __( 'Button', 'haikuform' ) ],
	];
	var AUTO_OPEN = [ 'popup', 'slider', 'full_page' ];
	var STATUS = {
		live: __( 'Live', 'haikuform' ),
		closed: __( 'Closed', 'haikuform' ),
		scheduled: __( 'Scheduled', 'haikuform' ),
		draft: __( 'Draft', 'haikuform' ),
		unpublished: __( 'Unpublished', 'haikuform' ),
		archived: __( 'Archived', 'haikuform' ),
	};
	var SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;

	/** The Haikuform mark. */
	function mark( size ) {
		return el(
			'svg',
			{ viewBox: '0 0 64 64', width: size, height: size, 'aria-hidden': true, focusable: false },
			el( 'rect', { x: 2, y: 2, width: 60, height: 60, rx: 14, fill: '#E2452C' } ),
			el( 'rect', { x: 14, y: 17.5, width: 25.71, height: 6.5, rx: 3.25, fill: '#fff' } ),
			el( 'rect', { x: 14, y: 28.75, width: 36, height: 6.5, rx: 3.25, fill: '#fff' } ),
			el( 'rect', { x: 14, y: 40, width: 25.71, height: 6.5, rx: 3.25, fill: '#fff' } )
		);
	}

	/** A small drawing of each embed type, for the type buttons. */
	function typeIcon( type ) {
		var box = el( 'rect', { x: 1.5, y: 3.5, width: 21, height: 17, rx: 2, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 } );
		var shapes = {
			inline: el( 'rect', { x: 5, y: 7, width: 14, height: 10, rx: 1, fill: 'currentColor' } ),
			popup: el( 'rect', { x: 6, y: 7, width: 12, height: 10, rx: 1.5, fill: 'currentColor' } ),
			slider: el( 'rect', { x: 13, y: 10, width: 7, height: 8, rx: 1, fill: 'currentColor' } ),
			side_tab: el( 'rect', { x: 19, y: 8, width: 3.5, height: 8, rx: 1, fill: 'currentColor' } ),
			full_page: el( 'rect', { x: 3, y: 5, width: 18, height: 14, rx: 1, fill: 'currentColor' } ),
			button: el( 'rect', { x: 6, y: 10, width: 12, height: 4.5, rx: 2.25, fill: 'currentColor' } ),
		};
		return el( 'svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': true, focusable: false }, box, shapes[ type ] );
	}

	/**
	 * A form id or link, as the plugin reads it on the server: its slug,
	 * host and link, or an error to show.
	 */
	function parseForm( ref ) {
		ref = ( ref || '' ).trim();
		if ( SLUG.test( ref ) ) {
			return { slug: ref, origin: appOrigin, url: appOrigin + '/f/' + ref };
		}
		var url;
		try {
			url = new URL( ref );
		} catch ( e ) {
			return { error: __( 'This Haikuform form couldn\'t be found. Check the link.', 'haikuform' ) };
		}
		var m = /^\/(?:f\/)?([a-z0-9][a-z0-9-]{0,80})\/?$/.exec( url.pathname );
		if ( ! m || url.username || url.password ) {
			return { error: __( 'This Haikuform form couldn\'t be found. Check the link.', 'haikuform' ) };
		}
		if ( url.origin === appOrigin ) {
			return { slug: m[ 1 ], origin: appOrigin, url: appOrigin + '/f/' + m[ 1 ] };
		}
		if ( url.protocol !== 'https:' || url.port || formHosts.indexOf( url.hostname ) === -1 ) {
			return {
				error: sprintf(
					/* translators: %s: a domain name, such as forms.example.com */
					__( '%s isn\'t one of your form domains yet. Add it under Settings → Haikuform.', 'haikuform' ),
					url.hostname
				),
			};
		}
		return { slug: m[ 1 ], origin: url.origin, url: url.origin + '/' + m[ 1 ] };
	}

	/** The block's settings as a shortcode, leaving out defaults. */
	function shortcode( a ) {
		var clean = function ( v ) {
			return String( v ).replace( /["\[\]]/g, '' );
		};
		var out = '[haikuform form="' + clean( a.form ) + '" type="' + clean( a.type || 'inline' ) + '"';
		if ( ( a.type || 'inline' ) === 'inline' && a.height && a.height !== 'auto' ) {
			out += ' height="' + clean( a.height ) + '"';
		}
		if ( a.type && a.type !== 'inline' && a.buttonText ) {
			out += ' button_text="' + clean( a.buttonText ) + '"';
		}
		if ( a.buttonColor ) {
			out += ' button_color="' + clean( a.buttonColor ) + '"';
		}
		if ( AUTO_OPEN.indexOf( a.type ) !== -1 && a.trigger && a.trigger !== 'click' ) {
			out += ' trigger="' + clean( a.trigger ) + '"';
			if ( a.trigger === 'delay' ) {
				out += ' delay="' + Number( a.delay || 0 ) + '"';
			}
			if ( a.trigger === 'scroll' ) {
				out += ' scroll="' + Number( a.scroll || 50 ) + '"';
			}
			if ( a.trigger === 'exit' && a.exitMobile ) {
				out += ' exit_mobile="' + clean( a.exitMobile ) + '"';
			}
			if ( a.trigger === 'exit' && a.exitCap ) {
				out += ' cap="' + clean( a.exitCap ) + '"';
			}
		}
		if ( a.theme ) {
			out += ' theme="' + clean( a.theme ) + '"';
		}
		out += ' page_details="' + ( a.pageDetails ? 'yes' : 'no' ) + '"';
		out += ' user_details="' + ( a.userDetails ? 'yes' : 'no' ) + '"';
		return out + ']';
	}

	/** Choosing a form: a searchable list when connected, else a link. */
	function Picker( props ) {
		var connected = !! data.connected;
		var _link = useState( '' );
		var link = _link[ 0 ];
		var setLink = _link[ 1 ];
		var _err = useState( '' );
		var error = _err[ 0 ];
		var setError = _err[ 1 ];
		var _q = useState( '' );
		var query = _q[ 0 ];
		var setQuery = _q[ 1 ];
		var _forms = useState( null );
		var forms = _forms[ 0 ];
		var setForms = _forms[ 1 ];
		var _pasting = useState( ! connected );
		var pasting = _pasting[ 0 ];
		var setPasting = _pasting[ 1 ];

		useEffect(
			function () {
				if ( ! connected || pasting ) {
					return undefined;
				}
				var live = true;
				var timer = setTimeout( function () {
					wp.apiFetch( { path: '/haikuform/v1/forms?search=' + encodeURIComponent( query ) } )
						.then( function ( res ) {
							if ( live ) {
								setForms( res.forms || [] );
								setError( '' );
							}
						} )
						.catch( function ( e ) {
							if ( live ) {
								setForms( [] );
								setError( ( e && e.message ) || __( 'Couldn\'t list your forms.', 'haikuform' ) );
							}
						} );
				}, query ? 250 : 0 );
				return function () {
					live = false;
					clearTimeout( timer );
				};
			},
			[ query, pasting ]
		);

		function submitLink( event ) {
			event.preventDefault();
			var parsed = parseForm( link );
			if ( parsed.error ) {
				setError( parsed.error );
				return;
			}
			props.onPick( { url: parsed.url, id: '', name: '' } );
		}

		var body;
		if ( pasting ) {
			body = el(
				'form',
				{ className: 'haikuform-link-form', onSubmit: submitLink },
				el( c.TextControl, {
					__nextHasNoMarginBottom: true,
					label: __( 'Form link', 'haikuform' ),
					hideLabelFromVision: true,
					placeholder: appOrigin + '/f/…',
					value: link,
					onChange: function ( v ) {
						setLink( v );
						setError( '' );
					},
				} ),
				el( c.Button, { variant: 'primary', type: 'submit' }, __( 'Embed', 'haikuform' ) )
			);
		} else {
			body = el(
				'div',
				{ className: 'haikuform-picker' },
				el( c.SearchControl, {
					__nextHasNoMarginBottom: true,
					label: __( 'Search your forms', 'haikuform' ),
					value: query,
					onChange: setQuery,
				} ),
				forms === null
					? el( c.Spinner )
					: forms.length === 0
					? el( 'p', { className: 'haikuform-empty' }, __( 'No forms found.', 'haikuform' ) )
					: el(
							'ul',
							{ className: 'haikuform-form-list', 'aria-label': __( 'Your forms', 'haikuform' ) },
							forms.map( function ( f ) {
								return el(
									'li',
									{ key: f.id },
									el(
										'button',
										{
											type: 'button',
											className: 'haikuform-form-row',
											onClick: function () {
												props.onPick( f );
											},
										},
										el( 'span', { className: 'haikuform-form-name' }, f.name || f.url ),
										el( 'span', { className: 'haikuform-status is-' + f.status }, STATUS[ f.status ] || f.status )
									)
								);
							} )
					  )
			);
		}

		return el(
			c.Placeholder,
			{
				icon: mark( 24 ),
				label: __( 'Add a Haikuform form', 'haikuform' ),
				instructions: pasting
					? __( 'Paste the form\'s link from Haikuform (Share → Link).', 'haikuform' )
					: __( 'Pick one of your forms.', 'haikuform' ),
				className: 'haikuform-placeholder',
			},
			body,
			error ? el( 'p', { className: 'haikuform-error', role: 'alert' }, error ) : null,
			el(
				'p',
				{ className: 'haikuform-switch' },
				connected
					? el(
							c.Button,
							{
								variant: 'link',
								onClick: function () {
									setPasting( ! pasting );
									setError( '' );
								},
							},
							pasting ? __( 'Pick from your forms', 'haikuform' ) : __( 'Paste a link instead', 'haikuform' )
					  )
					: data.settingsUrl
					? el( c.ExternalLink, { href: data.settingsUrl }, __( 'Connect to pick from a list', 'haikuform' ) )
					: null
			)
		);
	}

	/** What the form will look like: the live form for inline (a preview
	 * that counts no view), and the launcher's shape for the others. */
	function Preview( props ) {
		var a = props.attributes;
		var parsed = parseForm( a.form );
		if ( parsed.error ) {
			return el( c.Notice, { status: 'warning', isDismissible: false }, parsed.error );
		}
		var type = a.type || 'inline';
		var color = a.buttonColor || '#1f1f1f';
		var label = a.buttonText || __( 'Open form', 'haikuform' );
		if ( type === 'inline' ) {
			var h = /^(\d{3,4})(px)?$/.exec( a.height || '' );
			return el( 'iframe', {
				className: 'haikuform-preview-frame',
				src: parsed.url + '?embed=1&preview=1' + ( a.theme ? '&theme=' + encodeURIComponent( a.theme ) : '' ),
				title: a.formName || __( 'Form preview', 'haikuform' ),
				tabIndex: -1,
				style: { height: ( h ? Math.min( Math.max( Number( h[ 1 ] ), 200 ), 4000 ) : 600 ) + 'px' },
			} );
		}
		var launcher = el( 'span', { className: 'haikuform-launcher is-' + type, style: { background: color } }, label );
		var opens = {
			popup: __( 'Opens the form in a popup.', 'haikuform' ),
			slider: __( 'Opens the form in a panel at the corner of the page.', 'haikuform' ),
			side_tab: __( 'A tab on the right edge opens the form.', 'haikuform' ),
			full_page: __( 'Opens the form over the whole page.', 'haikuform' ),
			button: __( 'The button opens the form in a popup.', 'haikuform' ),
		};
		var when = '';
		if ( AUTO_OPEN.indexOf( type ) !== -1 ) {
			if ( a.trigger === 'load' ) {
				when = __( 'It also opens by itself when the page loads, once per visit.', 'haikuform' );
			} else if ( a.trigger === 'delay' ) {
				/* translators: %d: seconds */
				when = sprintf( __( 'It also opens by itself after %d seconds, once per visit.', 'haikuform' ), a.delay || 0 );
			} else if ( a.trigger === 'scroll' ) {
				/* translators: %d: percent */
				when = sprintf( __( 'It also opens by itself at %d%% down the page, once per visit.', 'haikuform' ), a.scroll || 50 );
			} else if ( a.trigger === 'exit' ) {
				when = __( 'It also opens by itself when a visitor is about to leave the page (Starter plan and up).', 'haikuform' );
			}
		}
		return el(
			'div',
			{ className: 'haikuform-preview-shape is-' + type },
			el( 'div', { className: 'haikuform-page' }, launcher ),
			el(
				'p',
				{ className: 'haikuform-preview-note' },
				( a.formName ? a.formName + ' · ' : '' ) + opens[ type ] + ( when ? ' ' + when : '' )
			)
		);
	}

	function Edit( props ) {
		var a = props.attributes;
		var set = props.setAttributes;
		var blockProps = be.useBlockProps( { className: 'haikuform-block' } );
		var replaceBlocks = wp.data.useDispatch( 'core/block-editor' ).replaceBlocks;

		// A new block starts from the defaults in Settings → Haikuform.
		useEffect( function () {
			if ( ! a.type ) {
				set( {
					type: defaults.type || 'inline',
					buttonText: a.buttonText || defaults.button_text || '',
					pageDetails: !! defaults.page_details,
					userDetails: !! defaults.user_details,
				} );
			}
		}, [] );

		if ( ! a.form ) {
			return el(
				'div',
				blockProps,
				el( Picker, {
					onPick: function ( f ) {
						set( { form: f.url, formId: f.id || '', formName: f.name || '' } );
					},
				} )
			);
		}

		var type = a.type || 'inline';
		var builder = a.formId && appOrigin ? appOrigin + '/forms/' + encodeURIComponent( a.formId ) : '';

		var inspector = el(
			be.InspectorControls,
			null,
			el(
				c.PanelBody,
				{ title: __( 'Form', 'haikuform' ) },
				el( 'p', { className: 'haikuform-chosen' }, a.formName || a.form ),
				el(
					'div',
					{ className: 'haikuform-row' },
					el(
						c.Button,
						{
							variant: 'secondary',
							onClick: function () {
								set( { form: '', formId: '', formName: '' } );
							},
						},
						__( 'Change form', 'haikuform' )
					),
					builder ? el( c.ExternalLink, { href: builder }, __( 'Open in Haikuform', 'haikuform' ) ) : null
				)
			),
			el(
				c.PanelBody,
				{ title: __( 'Embed', 'haikuform' ) },
				el( 'p', { className: 'haikuform-label', id: 'haikuform-type-label' }, __( 'Embed type', 'haikuform' ) ),
				el(
					'div',
					{ className: 'haikuform-types', role: 'radiogroup', 'aria-labelledby': 'haikuform-type-label' },
					TYPES.map( function ( t ) {
						return el(
							'button',
							{
								key: t[ 0 ],
								type: 'button',
								role: 'radio',
								'aria-checked': type === t[ 0 ],
								className: 'haikuform-type' + ( type === t[ 0 ] ? ' is-selected' : '' ),
								onClick: function () {
									set( { type: t[ 0 ] } );
								},
							},
							typeIcon( t[ 0 ] ),
							el( 'span', null, t[ 1 ] )
						);
					} )
				),
				type === 'inline'
					? el(
							Fragment,
							null,
							el( c.ToggleControl, {
								__nextHasNoMarginBottom: true,
								label: __( 'Grow with the form', 'haikuform' ),
								help: __( 'Off: a fixed height, and the form scrolls inside it.', 'haikuform' ),
								checked: ! a.height || a.height === 'auto',
								onChange: function ( on ) {
									set( { height: on ? 'auto' : '600px' } );
								},
							} ),
							a.height && a.height !== 'auto'
								? el( c.RangeControl, {
										__nextHasNoMarginBottom: true,
										label: __( 'Height (px)', 'haikuform' ),
										min: 200,
										max: 2000,
										step: 10,
										value: parseInt( a.height, 10 ) || 600,
										onChange: function ( v ) {
											set( { height: ( v || 600 ) + 'px' } );
										},
								  } )
								: null
					  )
					: el(
							Fragment,
							null,
							el( c.TextControl, {
								__nextHasNoMarginBottom: true,
								label: __( 'Button text', 'haikuform' ),
								value: a.buttonText,
								maxLength: 40,
								placeholder: __( 'Open form', 'haikuform' ),
								onChange: function ( v ) {
									set( { buttonText: v } );
								},
							} ),
							el( 'p', { className: 'haikuform-label' }, __( 'Button colour', 'haikuform' ) ),
							el( c.ColorPalette, {
								value: a.buttonColor || undefined,
								disableCustomColors: false,
								clearable: true,
								onChange: function ( v ) {
									set( { buttonColor: v && /^#[0-9a-fA-F]{6}$/.test( v ) ? v : '' } );
								},
							} )
					  ),
				AUTO_OPEN.indexOf( type ) !== -1
					? el(
							Fragment,
							null,
							el( c.SelectControl, {
								__nextHasNoMarginBottom: true,
								label: __( 'Opens', 'haikuform' ),
								value: a.trigger || 'click',
								options: [
									{ value: 'click', label: __( 'When the button is clicked', 'haikuform' ) },
									{ value: 'load', label: __( 'When the page loads', 'haikuform' ) },
									{ value: 'delay', label: __( 'After a delay', 'haikuform' ) },
									{ value: 'scroll', label: __( 'When they scroll down', 'haikuform' ) },
									{ value: 'exit', label: __( 'When they\'re about to leave', 'haikuform' ) },
								],
								onChange: function ( v ) {
									set( { trigger: v } );
								},
							} ),
							a.trigger === 'delay'
								? el( c.RangeControl, {
										__nextHasNoMarginBottom: true,
										label: __( 'Seconds', 'haikuform' ),
										min: 1,
										max: 120,
										value: a.delay,
										onChange: function ( v ) {
											set( { delay: v || 5 } );
										},
								  } )
								: null,
							a.trigger === 'scroll'
								? el( c.RangeControl, {
										__nextHasNoMarginBottom: true,
										label: __( 'Percent down the page', 'haikuform' ),
										min: 1,
										max: 100,
										value: a.scroll,
										onChange: function ( v ) {
											set( { scroll: v || 50 } );
										},
								  } )
								: null,
							a.trigger === 'exit'
								? el( c.SelectControl, {
										__nextHasNoMarginBottom: true,
										label: __( 'On phones', 'haikuform' ),
										value: a.exitMobile || '',
										options: [
											{ value: '', label: __( 'As set on the form', 'haikuform' ) },
											{ value: 'scroll-up', label: __( 'Fast scroll up', 'haikuform' ) },
											{ value: 'time', label: __( 'After a time on the page', 'haikuform' ) },
											{ value: 'both', label: __( 'Both', 'haikuform' ) },
											{ value: 'off', label: __( 'Don\'t show on phones', 'haikuform' ) },
										],
										onChange: function ( v ) {
											set( { exitMobile: v } );
										},
								  } )
								: null,
							a.trigger === 'exit'
								? el( c.SelectControl, {
										__nextHasNoMarginBottom: true,
										label: __( 'How often', 'haikuform' ),
										help: __( 'The wait, page rules and consent are set on the form in Haikuform, under Share → Embed.', 'haikuform' ),
										value: a.exitCap || '',
										options: [
											{ value: '', label: __( 'As set on the form', 'haikuform' ) },
											{ value: 'visit', label: __( 'Once a visit', 'haikuform' ) },
											{ value: '1d', label: __( 'Once a day', 'haikuform' ) },
											{ value: '7d', label: __( 'Once every 7 days', 'haikuform' ) },
											{ value: '30d', label: __( 'Once every 30 days', 'haikuform' ) },
											{ value: 'once', label: __( 'Only once', 'haikuform' ) },
											{ value: 'always', label: __( 'Every time (for testing)', 'haikuform' ) },
										],
										onChange: function ( v ) {
											set( { exitCap: v } );
										},
								  } )
								: null
					  )
					: null,
				el( c.TextControl, {
					__nextHasNoMarginBottom: true,
					label: __( 'Link theme (optional)', 'haikuform' ),
					help: __( 'A link theme\'s id from Haikuform, to show this form in another of its themes.', 'haikuform' ),
					value: a.theme,
					onChange: function ( v ) {
						set( { theme: v.toLowerCase().replace( /[^a-z0-9-]/g, '' ).slice( 0, 40 ) } );
					},
				} )
			),
			el(
				c.PanelBody,
				{ title: __( 'Hidden fields', 'haikuform' ), initialOpen: false },
				el( c.ToggleControl, {
					__nextHasNoMarginBottom: true,
					label: __( 'Send page details to the form', 'haikuform' ),
					help: __( 'The page URL, page title and UTM values go to the form\'s hidden fields page_url, page_title, utm_source, utm_medium, utm_campaign, utm_term and utm_content, if it has them.', 'haikuform' ),
					checked: !! a.pageDetails,
					onChange: function ( v ) {
						set( { pageDetails: v } );
					},
				} ),
				el( c.ToggleControl, {
					__nextHasNoMarginBottom: true,
					label: __( 'Also send the logged-in visitor\'s name and email', 'haikuform' ),
					help: __( 'Personal data: it goes to the hidden fields name and email. Mention it in your privacy policy.', 'haikuform' ),
					checked: !! a.userDetails,
					onChange: function ( v ) {
						set( { userDetails: v } );
					},
				} )
			)
		);

		var menu = el( be.BlockSettingsMenuControls, null, function ( p ) {
			if ( ! p.selectedClientIds || p.selectedClientIds.indexOf( props.clientId ) === -1 ) {
				return null;
			}
			return el(
				c.MenuItem,
				{
					onClick: function () {
						replaceBlocks( props.clientId, wp.blocks.createBlock( 'core/shortcode', { text: shortcode( a ) } ) );
						if ( p.onClose ) {
							p.onClose();
						}
					},
				},
				__( 'Convert to shortcode', 'haikuform' )
			);
		} );

		return el( 'div', blockProps, inspector, menu, el( Preview, { attributes: a } ) );
	}

	/** [haikuform …] shortcodes pasted into the editor become blocks. */
	function named( name, fallback ) {
		return {
			type: 'string',
			shortcode: function ( s ) {
				return s.named[ name ] !== undefined ? s.named[ name ] : fallback;
			},
		};
	}
	function yes( name ) {
		return {
			type: 'boolean',
			shortcode: function ( s ) {
				return [ 'yes', 'true', '1', 'on' ].indexOf( String( s.named[ name ] || '' ).toLowerCase() ) !== -1;
			},
		};
	}
	function num( name, fallback ) {
		return {
			type: 'number',
			shortcode: function ( s ) {
				var n = parseInt( s.named[ name ], 10 );
				return isNaN( n ) ? fallback : n;
			},
		};
	}

	wp.blocks.registerBlockType( 'haikuform/form', {
		icon: mark( 24 ),
		edit: Edit,
		save: function () {
			return null;
		},
		transforms: {
			from: [
				{
					type: 'shortcode',
					tag: 'haikuform',
					attributes: {
						form: named( 'form', '' ),
						type: named( 'type', 'inline' ),
						height: named( 'height', 'auto' ),
						buttonText: named( 'button_text', '' ),
						buttonColor: named( 'button_color', '' ),
						trigger: named( 'trigger', 'click' ),
						delay: num( 'delay', 5 ),
						scroll: num( 'scroll', 50 ),
						exitMobile: named( 'exit_mobile', '' ),
						exitCap: named( 'cap', '' ),
						theme: named( 'theme', '' ),
						pageDetails: yes( 'page_details' ),
						userDetails: yes( 'user_details' ),
					},
				},
			],
			to: [
				{
					type: 'block',
					blocks: [ 'core/shortcode' ],
					transform: function ( a ) {
						return wp.blocks.createBlock( 'core/shortcode', { text: shortcode( a ) } );
					},
				},
			],
		},
	} );
} )( window.wp );
