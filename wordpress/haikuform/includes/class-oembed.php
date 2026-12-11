<?php
/**
 * Haikuform links as an oEmbed provider: a form link pasted on its own
 * line becomes an inline form. Custom domains can't be listed ahead of
 * time; for those, the block's link field is the way in.
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

/**
 * The oEmbed provider.
 */
class Haikuform_Oembed {

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'init', array( __CLASS__, 'register' ) );
		add_filter( 'oembed_fetch_url', array( __CLASS__, 'tag_source' ), 10, 2 );
	}

	/**
	 * The link pattern for Haikuform's own address.
	 *
	 * @return string
	 */
	public static function pattern() {
		return '#^' . preg_quote( haikuform_app_origin(), '#' ) . '/f/[a-z0-9][a-z0-9-]{0,80}/?$#i';
	}

	/**
	 * Registers the provider.
	 */
	public static function register() {
		if ( '' === haikuform_app_origin() ) {
			return;
		}
		wp_oembed_add_provider( self::pattern(), haikuform_app_origin() . '/api/oembed', true );
	}

	/**
	 * Tags embeds made through oEmbed as coming from WordPress, for the
	 * form's embed analytics.
	 *
	 * @param string $provider The provider's request URL.
	 * @param string $url      The pasted link.
	 * @return string
	 */
	public static function tag_source( $provider, $url ) {
		if ( 0 === strpos( $provider, haikuform_app_origin() . '/api/oembed' ) && preg_match( self::pattern(), $url ) ) {
			return add_query_arg( 'source', 'wordpress', $provider );
		}
		return $provider;
	}
}
