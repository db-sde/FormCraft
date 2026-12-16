<?php
/**
 * The "Haikuform form" block, and the forms list it picks from.
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

/**
 * The block.
 */
class Haikuform_Block {

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'init', array( __CLASS__, 'register' ) );
		add_action( 'rest_api_init', array( __CLASS__, 'routes' ) );
		add_action( 'enqueue_block_editor_assets', array( __CLASS__, 'editor_data' ) );
	}

	/**
	 * Registers the block from its block.json.
	 */
	public static function register() {
		register_block_type( HAIKUFORM_DIR . 'blocks/form' );
	}

	/**
	 * GET /wp-json/haikuform/v1/forms?search=… for the block's picker:
	 * people who can edit posts, through the saved key (which never
	 * leaves the server).
	 */
	public static function routes() {
		register_rest_route(
			'haikuform/v1',
			'/forms',
			array(
				'methods'             => 'GET',
				'callback'            => array( __CLASS__, 'forms' ),
				'permission_callback' => function () {
					return current_user_can( 'edit_posts' );
				},
				'args'                => array(
					'search' => array(
						'type'              => 'string',
						'default'           => '',
						'sanitize_callback' => 'sanitize_text_field',
					),
				),
			)
		);
	}

	/**
	 * The forms.
	 *
	 * @param WP_REST_Request $request The request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function forms( $request ) {
		if ( ! Haikuform_Api::connected() ) {
			return new WP_Error( 'haikuform_no_key', __( 'Connect Haikuform under Settings → Haikuform to pick from your forms.', 'haikuform' ), array( 'status' => 400 ) );
		}
		$forms = Haikuform_Api::forms( substr( (string) $request->get_param( 'search' ), 0, 100 ) );
		if ( is_wp_error( $forms ) ) {
			return new WP_Error( $forms->get_error_code(), $forms->get_error_message(), array( 'status' => 502 ) );
		}
		return rest_ensure_response( array( 'forms' => $forms ) );
	}

	/**
	 * What the editor script needs: whether a key is saved (never the
	 * key), the defaults, Haikuform's address and the trusted domains.
	 */
	public static function editor_data() {
		$handle = generate_block_asset_handle( 'haikuform/form', 'editorScript' );
		$data   = array(
			'connected'   => Haikuform_Api::connected(),
			'appOrigin'   => haikuform_app_origin(),
			'formHosts'   => haikuform_form_hosts(),
			'defaults'    => haikuform_defaults(),
			'settingsUrl' => current_user_can( 'manage_options' ) ? admin_url( 'options-general.php?page=haikuform' ) : '',
			'markUrl'     => HAIKUFORM_URL . 'assets/mark.svg',
		);
		wp_add_inline_script( $handle, 'window.haikuformBlock = ' . wp_json_encode( $data ) . ';', 'before' );
	}

	/**
	 * The block's attributes as the embed's arguments.
	 *
	 * @param array $attributes The block's attributes.
	 * @return array
	 */
	public static function args( $attributes ) {
		$a = is_array( $attributes ) ? $attributes : array();
		return array(
			'form'         => isset( $a['form'] ) ? $a['form'] : '',
			'type'         => isset( $a['type'] ) ? $a['type'] : 'inline',
			'height'       => isset( $a['height'] ) ? $a['height'] : 'auto',
			'button_text'  => isset( $a['buttonText'] ) ? $a['buttonText'] : '',
			'button_color' => isset( $a['buttonColor'] ) ? $a['buttonColor'] : '',
			'trigger'      => isset( $a['trigger'] ) ? $a['trigger'] : 'click',
			'delay'        => isset( $a['delay'] ) ? (int) $a['delay'] : 5,
			'scroll'       => isset( $a['scroll'] ) ? (int) $a['scroll'] : 50,
			'exit_mobile'  => isset( $a['exitMobile'] ) ? $a['exitMobile'] : '',
			'cap'          => isset( $a['exitCap'] ) ? $a['exitCap'] : '',
			'theme'        => isset( $a['theme'] ) ? $a['theme'] : '',
			'page_details' => ! empty( $a['pageDetails'] ),
			'user_details' => ! empty( $a['userDetails'] ),
		);
	}
}
