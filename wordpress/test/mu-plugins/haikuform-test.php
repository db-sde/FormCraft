<?php
/**
 * Test site only (wordpress/test/up.sh), never shipped: points the
 * plugin at the local Haikuform on the host and logs every request the
 * WordPress server makes, so tests can check it makes none to Haikuform.
 *
 * @package Haikuform
 */

define( 'HAIKUFORM_APP_URL', 'http://localhost:3007' );

add_filter(
	'pre_http_request',
	function ( $pre, $args, $url ) {
		static $inner = false;
		file_put_contents( WP_CONTENT_DIR . '/hk-http.log', $url . "\n", FILE_APPEND ); // phpcs:ignore
		if ( $inner || 0 !== strpos( $url, 'http://localhost:3007' ) ) {
			return $pre;
		}
		// Inside the container, the host's localhost is host.docker.internal.
		$inner                    = true;
		$args['headers']          = isset( $args['headers'] ) ? (array) $args['headers'] : array();
		$args['headers']['Host']  = 'localhost:3007';
		$args['reject_unsafe_urls'] = false;
		$response                 = wp_remote_request( 'http://host.docker.internal:3007' . substr( $url, strlen( 'http://localhost:3007' ) ), $args );
		$inner                    = false;
		return $response;
	},
	10,
	3
);
