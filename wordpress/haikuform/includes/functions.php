<?php
/**
 * The embed: one function draws a form for the block, the shortcode and
 * the Elementor widget, as Haikuform's own embed code does.
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

/**
 * Embed types: what the block, shortcode and widget call them, and the
 * embed script's name for each.
 *
 * @return array<string,string>
 */
function haikuform_embed_types() {
	return array(
		'inline'    => 'inline',
		'popup'     => 'popup',
		'slider'    => 'slide-in',
		'side_tab'  => 'side-tab',
		'full_page' => 'full-page',
		'button'    => 'button',
	);
}

/**
 * Embed types with their labels, for pickers.
 *
 * @return array<string,string>
 */
function haikuform_embed_type_labels() {
	return array(
		'inline'    => __( 'Inline', 'haikuform' ),
		'popup'     => __( 'Popup', 'haikuform' ),
		'slider'    => __( 'Slide-in', 'haikuform' ),
		'side_tab'  => __( 'Side tab', 'haikuform' ),
		'full_page' => __( 'Full page', 'haikuform' ),
		'button'    => __( 'Button', 'haikuform' ),
	);
}

/**
 * Exit intent on phones, for pickers. Empty: what the form says.
 *
 * @return array<string,string>
 */
function haikuform_exit_mobile_labels() {
	return array(
		''          => __( 'As set on the form', 'haikuform' ),
		'scroll-up' => __( 'Fast scroll up', 'haikuform' ),
		'time'      => __( 'After a time on the page', 'haikuform' ),
		'both'      => __( 'Both', 'haikuform' ),
		'off'       => __( 'Don\'t show on phones', 'haikuform' ),
	);
}

/**
 * How often an exit popup may show, for pickers. Empty: what the form says.
 *
 * @return array<string,string>
 */
function haikuform_exit_cap_labels() {
	return array(
		''       => __( 'As set on the form', 'haikuform' ),
		'visit'  => __( 'Once a visit', 'haikuform' ),
		'1d'     => __( 'Once a day', 'haikuform' ),
		'7d'     => __( 'Once every 7 days', 'haikuform' ),
		'30d'    => __( 'Once every 30 days', 'haikuform' ),
		'once'   => __( 'Only once', 'haikuform' ),
		'always' => __( 'Every time (for testing)', 'haikuform' ),
	);
}

/**
 * Haikuform's own address, without a trailing slash.
 *
 * @return string
 */
function haikuform_app_origin() {
	$parts = wp_parse_url( HAIKUFORM_APP_URL );
	if ( empty( $parts['scheme'] ) || empty( $parts['host'] ) ) {
		return '';
	}
	$origin = strtolower( $parts['scheme'] . '://' . $parts['host'] );
	if ( ! empty( $parts['port'] ) ) {
		$origin .= ':' . (int) $parts['port'];
	}
	return $origin;
}

/**
 * The form domains this site trusts besides Haikuform's own: custom
 * domains the owner added in Settings → Haikuform, or that came with the
 * forms list. The embed script is loaded from a form's own host, so only
 * these hosts may be used: anyone who can write a post can't make the
 * page load a script from somewhere else.
 *
 * @return string[] Lowercase hostnames.
 */
function haikuform_form_hosts() {
	$hosts = get_option( 'haikuform_form_hosts', array() );
	return is_array( $hosts ) ? array_values( array_filter( array_map( 'haikuform_clean_host', $hosts ) ) ) : array();
}

/**
 * A hostname, or '' when it isn't one.
 *
 * @param mixed $host A hostname, or a link to take it from.
 * @return string
 */
function haikuform_clean_host( $host ) {
	$host = strtolower( trim( (string) $host ) );
	if ( false !== strpos( $host, '/' ) ) {
		$parsed = wp_parse_url( ( 0 === strpos( $host, 'http' ) ? '' : 'https://' ) . $host, PHP_URL_HOST );
		$host   = is_string( $parsed ) ? $parsed : '';
	}
	return preg_match( '/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/', $host ) ? $host : '';
}

/**
 * Reads a form reference: a form's short id ("abc123") or its link, on
 * Haikuform or on a custom domain.
 *
 * @param string $ref The form id or link.
 * @return array{slug:string,origin:string,url:string}|WP_Error
 */
function haikuform_parse_form( $ref ) {
	$ref  = trim( (string) $ref );
	$slug = '/^[a-z0-9][a-z0-9-]{0,80}$/';
	$app  = haikuform_app_origin();
	if ( preg_match( $slug, $ref ) ) {
		return array(
			'slug'   => $ref,
			'origin' => $app,
			'url'    => $app . '/f/' . $ref,
		);
	}
	$parts = wp_parse_url( $ref );
	if ( ! is_array( $parts ) || empty( $parts['scheme'] ) || empty( $parts['host'] ) || isset( $parts['user'] ) || isset( $parts['pass'] ) ) {
		return new WP_Error( 'haikuform_invalid', __( 'This Haikuform form couldn\'t be found. Check the link.', 'haikuform' ) );
	}
	$scheme = strtolower( $parts['scheme'] );
	$origin = $scheme . '://' . strtolower( $parts['host'] ) . ( empty( $parts['port'] ) ? '' : ':' . (int) $parts['port'] );
	$path   = isset( $parts['path'] ) ? $parts['path'] : '/';
	if ( ! preg_match( '#^/(?:f/)?([a-z0-9][a-z0-9-]{0,80})/?$#', $path, $m ) ) {
		return new WP_Error( 'haikuform_invalid', __( 'This Haikuform form couldn\'t be found. Check the link.', 'haikuform' ) );
	}
	if ( $origin === $app ) {
		return array(
			'slug'   => $m[1],
			'origin' => $app,
			'url'    => $app . '/f/' . $m[1],
		);
	}
	if ( 'https' !== $scheme || ! empty( $parts['port'] ) || ! in_array( strtolower( $parts['host'] ), haikuform_form_hosts(), true ) ) {
		return new WP_Error(
			'haikuform_unknown_host',
			sprintf(
				/* translators: %s: a domain name, such as forms.example.com */
				__( '%s isn\'t one of your form domains yet. Add it under Settings → Haikuform.', 'haikuform' ),
				strtolower( $parts['host'] )
			)
		);
	}
	return array(
		'slug'   => $m[1],
		'origin' => $origin,
		'url'    => $origin . '/' . $m[1],
	);
}

/**
 * The defaults for new blocks, shortcodes and widgets (Settings → Haikuform).
 *
 * @return array{type:string,button_text:string,page_details:bool,user_details:bool}
 */
function haikuform_defaults() {
	$saved = get_option( 'haikuform_defaults', array() );
	$saved = is_array( $saved ) ? $saved : array();
	$type  = isset( $saved['type'] ) && isset( haikuform_embed_types()[ $saved['type'] ] ) ? $saved['type'] : 'inline';
	return array(
		'type'         => $type,
		'button_text'  => isset( $saved['button_text'] ) ? (string) $saved['button_text'] : '',
		'page_details' => ! empty( $saved['page_details'] ),
		'user_details' => ! empty( $saved['user_details'] ),
	);
}

/**
 * Draws a form. Unknown keys are ignored; anything malformed falls back
 * to the default. A missing or invalid form draws nothing for visitors
 * and a short notice for people who can edit posts.
 *
 * @param array $args {
 *     @type string $form         Form id, or its link (custom domains allowed).
 *     @type string $type         inline | popup | slider | side_tab | full_page | button.
 *     @type string $height       Inline only: 'auto' (grows with the form) or pixels, e.g. '600px'.
 *     @type string $button_text  Popup, slider, side tab, full page and button types.
 *     @type string $button_color A hex colour, e.g. '#c93a23'.
 *     @type string $trigger      click | load | delay | scroll | exit (popup, slider and full page).
 *     @type int    $delay        Seconds, when trigger is delay.
 *     @type int    $scroll       Percent of the page, when trigger is scroll.
 *     @type string $exit_mobile  Exit: scroll-up | time | both | off. Empty: the form's setting.
 *     @type int    $exit_time    Exit, phones: seconds on the page (10 to 300).
 *     @type string $cap          Exit: visit | 1d | 7d | 30d | once | always.
 *     @type int    $min_time     Exit: seconds before it can show (0 to 60).
 *     @type int    $min_scroll   Exit: percent scrolled before it can show (0 to 90).
 *     @type string $pages        Exit: paths it shows on, comma-separated, * a wildcard.
 *     @type string $exclude      Exit: paths it never shows on.
 *     @type string $consent      Exit: yes to wait for haikuform.consent(true).
 *     @type bool   $no_button    Opens by itself only: no button of its own.
 *     @type string $theme        A link theme's id (?theme=).
 *     @type array  $hidden       Hidden-field values, name => value.
 *     @type bool   $page_details Send the page's address, title and UTM values.
 *     @type bool   $user_details Send the logged-in visitor's name and email.
 * }
 * @return string HTML.
 */
function haikuform_render_embed( $args ) {
	$args = is_array( $args ) ? $args : array();
	$form = haikuform_parse_form( isset( $args['form'] ) ? $args['form'] : '' );
	if ( is_wp_error( $form ) ) {
		return haikuform_editor_notice( $form->get_error_message() );
	}

	$types = haikuform_embed_types();
	$type  = isset( $args['type'] ) ? sanitize_key( str_replace( '-', '_', (string) $args['type'] ) ) : 'inline';
	$mode  = isset( $types[ $type ] ) ? $types[ $type ] : 'inline';

	$attrs = array(
		'class'          => 'haikuform-embed',
		'data-haikuform' => $form['slug'],
		'data-mode'      => $mode,
		'data-source'    => 'wordpress',
	);

	if ( 'inline' === $mode ) {
		$height = isset( $args['height'] ) ? strtolower( trim( (string) $args['height'] ) ) : 'auto';
		if ( preg_match( '/^(\d{3,4})(px)?$/', $height, $m ) ) {
			$attrs['data-height'] = (string) min( max( (int) $m[1], 200 ), 4000 );
		}
	} else {
		$label = isset( $args['button_text'] ) ? trim( wp_strip_all_tags( (string) $args['button_text'] ) ) : '';
		if ( '' !== $label ) {
			$attrs['data-label'] = function_exists( 'mb_substr' ) ? mb_substr( $label, 0, 40 ) : substr( $label, 0, 40 );
		}
	}

	if ( in_array( $mode, array( 'popup', 'slide-in', 'full-page' ), true ) ) {
		$trigger = isset( $args['trigger'] ) ? sanitize_key( (string) $args['trigger'] ) : 'click';
		if ( 'load' === $trigger ) {
			$attrs['data-trigger'] = 'delay:0';
		} elseif ( 'delay' === $trigger ) {
			$attrs['data-trigger'] = 'delay:' . min( max( (int) ( isset( $args['delay'] ) ? $args['delay'] : 5 ), 0 ), 120 );
		} elseif ( 'scroll' === $trigger ) {
			$attrs['data-trigger'] = 'scroll:' . min( max( (int) ( isset( $args['scroll'] ) ? $args['scroll'] : 50 ), 1 ), 100 );
		} elseif ( 'exit' === $trigger ) {
			$attrs['data-trigger'] = 'exit';
			$attrs                 = array_merge( $attrs, haikuform_exit_attrs( $args ) );
		}
	}

	$color = isset( $args['button_color'] ) ? sanitize_hex_color( (string) $args['button_color'] ) : '';
	if ( $color && 7 === strlen( $color ) ) {
		$attrs['data-color'] = $color;
	}
	$theme = isset( $args['theme'] ) ? strtolower( trim( (string) $args['theme'] ) ) : '';
	if ( preg_match( '/^[a-z0-9][a-z0-9-]{0,39}$/', $theme ) ) {
		$attrs['data-theme'] = $theme;
	}

	$hidden = array();
	if ( isset( $args['hidden'] ) && is_array( $args['hidden'] ) ) {
		foreach ( $args['hidden'] as $name => $value ) {
			if ( is_string( $name ) && preg_match( '/^[a-z][a-z0-9_]{0,39}$/', $name ) && is_scalar( $value ) ) {
				$hidden[ $name ] = substr( (string) $value, 0, 500 );
			}
		}
	}
	if ( ! empty( $args['user_details'] ) && is_user_logged_in() ) {
		$user = wp_get_current_user();
		if ( $user->display_name ) {
			$hidden['name'] = $user->display_name;
		}
		if ( $user->user_email ) {
			$hidden['email'] = $user->user_email;
		}
	}
	if ( $hidden ) {
		$attrs['data-hidden'] = wp_json_encode( array_slice( $hidden, 0, 20, true ) );
	}
	if ( ! empty( $args['page_details'] ) ) {
		$attrs['data-page-details'] = '1';
	}
	// A form that only opens by itself, with no button of its own (the
	// site-wide exit popup).
	if ( ! empty( $args['no_button'] ) && isset( $attrs['data-trigger'] ) ) {
		$attrs['data-launcher'] = 'off';
	}

	haikuform_enqueue_embed_script( $form['origin'] );

	$html = '<div';
	foreach ( $attrs as $name => $value ) {
		$html .= ' ' . $name . '="' . esc_attr( $value ) . '"';
	}
	$html .= '></div>';
	$html .= '<noscript><a href="' . esc_url( $form['url'] ) . '">' . esc_html__( 'Open the form', 'haikuform' ) . '</a></noscript>';
	return $html;
}

/**
 * Exit intent's options as the embed's attributes. Anything empty or
 * malformed is left out, so the form's own settings in Haikuform apply.
 *
 * @param array $args See haikuform_render_embed().
 * @return array<string,string>
 */
function haikuform_exit_attrs( $args ) {
	$out    = array();
	$pick   = function ( $key, $allowed ) use ( $args ) {
		$value = isset( $args[ $key ] ) ? strtolower( trim( (string) $args[ $key ] ) ) : '';
		return in_array( $value, $allowed, true ) ? $value : '';
	};
	$number = function ( $key, $min, $max ) use ( $args ) {
		if ( ! isset( $args[ $key ] ) || '' === trim( (string) $args[ $key ] ) || ! is_numeric( $args[ $key ] ) ) {
			return '';
		}
		return (string) min( max( (int) $args[ $key ], $min ), $max );
	};
	$mobile = $pick( 'exit_mobile', array( 'scroll-up', 'time', 'both', 'off' ) );
	if ( '' !== $mobile ) {
		$out['data-exit-mobile'] = $mobile;
	}
	$cap = $pick( 'cap', array( 'visit', '1d', '7d', '30d', 'once', 'always' ) );
	if ( '' !== $cap ) {
		$out['data-cap'] = $cap;
	}
	foreach ( array(
		'exit_time'  => array( 'data-exit-time', 10, 300 ),
		'min_time'   => array( 'data-min-time', 0, 60 ),
		'min_scroll' => array( 'data-min-scroll', 0, 90 ),
	) as $key => $spec ) {
		$value = $number( $key, $spec[1], $spec[2] );
		if ( '' !== $value ) {
			$out[ $spec[0] ] = $value;
		}
	}
	foreach ( array(
		'pages'   => 'data-pages',
		'exclude' => 'data-exclude',
	) as $key => $name ) {
		if ( isset( $args[ $key ] ) && '' !== $args[ $key ] ) {
			$rules = haikuform_path_rules( $args[ $key ] );
			if ( $rules ) {
				$out[ $name ] = implode( ',', $rules );
			}
		}
	}
	$consent = isset( $args['consent'] ) ? strtolower( trim( (string) $args['consent'] ) ) : '';
	if ( in_array( $consent, array( 'yes', 'true', '1', 'on' ), true ) ) {
		$out['data-consent'] = '1';
	} elseif ( in_array( $consent, array( 'no', 'false', '0', 'off' ), true ) ) {
		$out['data-consent'] = '0';
	}
	return $out;
}

/**
 * Page rules for exit intent: paths with * as the only wildcard, at most
 * 20, each up to 200 characters.
 *
 * @param string|string[] $value Comma-separated, or a list.
 * @return string[]
 */
function haikuform_path_rules( $value ) {
	$items = is_array( $value ) ? $value : explode( ',', (string) $value );
	$rules = array();
	foreach ( $items as $item ) {
		$rule = trim( (string) $item );
		if ( preg_match( '#^[/*][^\s?\#,"<>]{0,199}$#', $rule ) && ! in_array( $rule, $rules, true ) ) {
			$rules[] = $rule;
		}
	}
	return array_slice( $rules, 0, 20 );
}

/**
 * Loads the embed script from the form's own host, once per page, in
 * the footer, and only on pages that draw a form.
 *
 * @param string $origin The form's scheme and host.
 */
function haikuform_enqueue_embed_script( $origin ) {
	$handle = $origin === haikuform_app_origin() ? 'haikuform-embed' : 'haikuform-embed-' . substr( md5( $origin ), 0, 8 );
	// The script's own cache header decides freshness: no ?ver=.
	wp_enqueue_script(
		$handle,
		$origin . '/api/embed/sdk.js',
		array(),
		null, // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion
		array(
			'in_footer' => true,
			'strategy'  => 'async',
		)
	);
}

/**
 * A notice for people who can edit posts; nothing for visitors.
 *
 * @param string $message The notice.
 * @return string HTML.
 */
function haikuform_editor_notice( $message ) {
	if ( ! current_user_can( 'edit_posts' ) ) {
		return '';
	}
	return '<p class="haikuform-notice" style="padding:12px 14px;border:1px dashed #c3c4c7;border-radius:6px;font-size:14px;">'
		. esc_html( $message ) . '</p>';
}
