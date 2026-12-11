<?php
/**
 * Haikuform's API, with the saved key: the workspace's forms for the
 * block and widget pickers. Nothing here runs until a key is saved.
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

/**
 * Calls to Haikuform's REST API.
 */
class Haikuform_Api {

	/** The forms list's transient. */
	const CACHE = 'haikuform_forms';

	/** How long the forms list is kept. */
	const CACHE_SECONDS = 300;

	/**
	 * The saved key, or ''.
	 *
	 * @return string
	 */
	public static function key() {
		$key = get_option( 'haikuform_api_key', '' );
		return is_string( $key ) ? $key : '';
	}

	/**
	 * Whether a key is saved.
	 *
	 * @return bool
	 */
	public static function connected() {
		return '' !== self::key();
	}

	/**
	 * A GET to the API.
	 *
	 * @param string $path  E.g. '/api/v1/forms'.
	 * @param array  $query Query parameters.
	 * @param string $key   A key to use instead of the saved one.
	 * @return array|WP_Error The decoded reply.
	 */
	public static function get( $path, $query = array(), $key = '' ) {
		$key = '' !== $key ? $key : self::key();
		if ( '' === $key ) {
			return new WP_Error( 'haikuform_no_key', __( 'Save an API key first.', 'haikuform' ) );
		}
		$url      = add_query_arg( array_map( 'rawurlencode', $query ), haikuform_app_origin() . $path );
		$response = wp_remote_get(
			$url,
			array(
				'timeout' => 8,
				'headers' => array(
					'Authorization' => 'Bearer ' . $key,
					'Accept'        => 'application/json',
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return new WP_Error( 'haikuform_unreachable', __( 'Couldn\'t reach Haikuform. Try again in a minute.', 'haikuform' ) );
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$body = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( 401 === $code ) {
			return new WP_Error( 'haikuform_bad_key', __( 'Haikuform didn\'t accept this key. Check it, or make a new one under Share → WordPress.', 'haikuform' ) );
		}
		if ( 403 === $code ) {
			return new WP_Error( 'haikuform_scope', __( 'This key can\'t read forms. Make one with the Read forms permission.', 'haikuform' ) );
		}
		if ( 429 === $code ) {
			return new WP_Error( 'haikuform_limited', __( 'Too many requests to Haikuform. Try again in a minute.', 'haikuform' ) );
		}
		if ( $code < 200 || $code >= 300 || ! is_array( $body ) ) {
			return new WP_Error( 'haikuform_error', __( 'Haikuform couldn\'t list your forms just now. Try again in a minute.', 'haikuform' ) );
		}
		return $body;
	}

	/**
	 * The workspace's forms (cached 5 minutes), most recently changed
	 * first. A search narrows them by name.
	 *
	 * @param string $search Part of a form's name.
	 * @return array[]|WP_Error Each with id, name, status, url and updated_at.
	 */
	public static function forms( $search = '' ) {
		$forms = get_transient( self::CACHE );
		if ( ! is_array( $forms ) ) {
			$body = self::get( '/api/v1/forms', array( 'limit' => '200' ) );
			if ( is_wp_error( $body ) ) {
				return $body;
			}
			$forms = array();
			foreach ( isset( $body['forms'] ) && is_array( $body['forms'] ) ? $body['forms'] : array() as $form ) {
				$clean = self::clean_form( $form );
				if ( $clean ) {
					$forms[] = $clean;
				}
			}
			set_transient( self::CACHE, $forms, self::CACHE_SECONDS );
			update_option( 'haikuform_forms_fetched', time(), false );
			self::learn_hosts( $forms );
		}
		$search = trim( (string) $search );
		if ( '' === $search ) {
			return $forms;
		}
		// A full list may not hold every match: ask Haikuform.
		if ( count( $forms ) >= 200 ) {
			$body = self::get(
				'/api/v1/forms',
				array(
					'limit'  => '50',
					'search' => $search,
				)
			);
			if ( is_wp_error( $body ) ) {
				return $body;
			}
			return array_values( array_filter( array_map( array( __CLASS__, 'clean_form' ), isset( $body['forms'] ) ? (array) $body['forms'] : array() ) ) );
		}
		return array_values(
			array_filter(
				$forms,
				function ( $form ) use ( $search ) {
					return false !== stripos( $form['name'], $search );
				}
			)
		);
	}

	/**
	 * One form from the API, with only what the pickers need.
	 *
	 * @param mixed $form A form from the API.
	 * @return array|null
	 */
	public static function clean_form( $form ) {
		if ( ! is_array( $form ) || empty( $form['url'] ) || empty( $form['id'] ) ) {
			return null;
		}
		$url = esc_url_raw( (string) $form['url'] );
		if ( '' === $url ) {
			return null;
		}
		return array(
			'id'         => sanitize_text_field( (string) $form['id'] ),
			'name'       => sanitize_text_field( (string) ( isset( $form['name'] ) ? $form['name'] : ( isset( $form['title'] ) ? $form['title'] : '' ) ) ),
			'status'     => sanitize_key( (string) ( isset( $form['status'] ) ? $form['status'] : '' ) ),
			'url'        => $url,
			'updated_at' => sanitize_text_field( (string) ( isset( $form['updated_at'] ) ? $form['updated_at'] : '' ) ),
		);
	}

	/**
	 * Custom domains in the forms list become trusted form domains, so a
	 * picked form on one just works.
	 *
	 * @param array[] $forms The cleaned forms.
	 */
	private static function learn_hosts( $forms ) {
		$app   = wp_parse_url( haikuform_app_origin(), PHP_URL_HOST );
		$hosts = haikuform_form_hosts();
		$added = false;
		foreach ( $forms as $form ) {
			$host = haikuform_clean_host( wp_parse_url( $form['url'], PHP_URL_HOST ) );
			if ( $host && $host !== $app && ! in_array( $host, $hosts, true ) && 0 === strpos( $form['url'], 'https://' ) ) {
				$hosts[] = $host;
				$added   = true;
			}
		}
		if ( $added ) {
			update_option( 'haikuform_form_hosts', array_slice( $hosts, 0, 20 ) );
		}
	}

	/**
	 * Forgets the forms list.
	 */
	public static function clear_cache() {
		delete_transient( self::CACHE );
	}
}
