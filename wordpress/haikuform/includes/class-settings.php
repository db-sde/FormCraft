<?php
/**
 * Settings → Haikuform: the API key, the forms list's cache, form
 * domains, the defaults for new blocks and the site-wide exit popup.
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

/**
 * The settings page.
 */
class Haikuform_Settings {

	/** The admin page's slug. */
	const PAGE = 'haikuform';

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_action( 'admin_post_haikuform_key', array( __CLASS__, 'handle_key' ) );
	}

	/**
	 * The menu item.
	 */
	public static function menu() {
		add_options_page(
			__( 'Haikuform', 'haikuform' ),
			__( 'Haikuform', 'haikuform' ),
			'manage_options',
			self::PAGE,
			array( __CLASS__, 'render' )
		);
	}

	/**
	 * The settings saved by "Save changes" (never the key, which has its
	 * own buttons and is never in the REST API's settings).
	 */
	public static function register() {
		register_setting(
			'haikuform',
			'haikuform_defaults',
			array(
				'type'              => 'object',
				'sanitize_callback' => array( __CLASS__, 'sanitize_defaults' ),
				'show_in_rest'      => false,
				'default'           => array(),
			)
		);
		register_setting(
			'haikuform',
			'haikuform_form_hosts',
			array(
				'type'              => 'array',
				'sanitize_callback' => array( __CLASS__, 'sanitize_hosts' ),
				'show_in_rest'      => false,
				'default'           => array(),
			)
		);
	}

	/**
	 * The defaults for new blocks.
	 *
	 * @param mixed $input The submitted values.
	 * @return array
	 */
	public static function sanitize_defaults( $input ) {
		$input = is_array( $input ) ? $input : array();
		$type  = isset( $input['type'] ) ? sanitize_key( $input['type'] ) : 'inline';
		return array(
			'type'         => isset( haikuform_embed_types()[ $type ] ) ? $type : 'inline',
			'button_text'  => isset( $input['button_text'] ) ? substr( sanitize_text_field( $input['button_text'] ), 0, 40 ) : '',
			'page_details' => ! empty( $input['page_details'] ),
			'user_details' => ! empty( $input['user_details'] ),
		);
	}

	/**
	 * Form domains, one per line (or a list, from the forms list).
	 *
	 * @param mixed $input A textarea's text, or a list.
	 * @return string[]
	 */
	public static function sanitize_hosts( $input ) {
		$items = is_array( $input ) ? $input : preg_split( '/[\s,]+/', (string) $input );
		$hosts = array();
		foreach ( $items as $item ) {
			$host = haikuform_clean_host( $item );
			if ( $host && ! in_array( $host, $hosts, true ) ) {
				$hosts[] = $host;
			}
		}
		return array_slice( $hosts, 0, 20 );
	}

	/**
	 * The key's buttons: save, test, remove, clear the cache, and hide
	 * the "Connect" note. Owners of the site only, with a nonce.
	 */
	public static function handle_key() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You can\'t change these settings.', 'haikuform' ), 403 );
		}
		check_admin_referer( 'haikuform_key' );
		$do  = isset( $_POST['haikuform_do'] ) ? sanitize_key( wp_unslash( $_POST['haikuform_do'] ) ) : '';
		$msg = '';
		if ( 'save' === $do ) {
			$key = isset( $_POST['haikuform_api_key'] ) ? trim( sanitize_text_field( wp_unslash( $_POST['haikuform_api_key'] ) ) ) : '';
			if ( ! preg_match( '/^[a-z]{2,8}_live_[A-Za-z0-9_-]{20,100}$/', $key ) ) {
				$msg = 'bad_format';
			} else {
				$result = self::test( $key );
				if ( is_wp_error( $result ) ) {
					self::flash( $result->get_error_message(), 'error' );
				} else {
					update_option( 'haikuform_api_key', $key, false );
					Haikuform_Api::clear_cache();
					$msg = 'saved';
				}
			}
		} elseif ( 'test' === $do ) {
			$result = self::test( Haikuform_Api::key() );
			if ( is_wp_error( $result ) ) {
				self::flash( $result->get_error_message(), 'error' );
			} else {
				$forms = Haikuform_Api::forms();
				$count = is_array( $forms ) ? count( $forms ) : 0;
				self::flash(
					sprintf(
						/* translators: 1: workspace name, 2: number of forms */
						_n( 'Works. Workspace: %1$s · %2$d form', 'Works. Workspace: %1$s · %2$d forms', $count, 'haikuform' ),
						$result,
						$count
					),
					'success'
				);
			}
		} elseif ( 'remove' === $do ) {
			delete_option( 'haikuform_api_key' );
			delete_option( 'haikuform_workspace' );
			delete_option( 'haikuform_forms_fetched' );
			Haikuform_Api::clear_cache();
			$msg = 'removed';
		} elseif ( 'clear' === $do ) {
			Haikuform_Api::clear_cache();
			$msg = 'cleared';
		} elseif ( 'dismiss' === $do ) {
			update_option( 'haikuform_notice_dismissed', 1, false );
		}
		$back = admin_url( 'options-general.php?page=' . self::PAGE );
		wp_safe_redirect( $msg ? add_query_arg( 'haikuform_msg', $msg, $back ) : $back );
		exit;
	}

	/**
	 * Checks a key: its workspace's name, or why it doesn't work.
	 *
	 * @param string $key The key.
	 * @return string|WP_Error
	 */
	private static function test( $key ) {
		$me = Haikuform_Api::get( '/api/v1/me', array(), $key );
		if ( is_wp_error( $me ) ) {
			return $me;
		}
		$scopes = isset( $me['permissions'] ) && is_array( $me['permissions'] ) ? $me['permissions'] : array();
		if ( ! in_array( 'forms:read', $scopes, true ) ) {
			return new WP_Error( 'haikuform_scope', __( 'This key can\'t read forms. Make one with the Read forms permission.', 'haikuform' ) );
		}
		$name = isset( $me['workspace']['name'] ) ? sanitize_text_field( (string) $me['workspace']['name'] ) : '';
		update_option( 'haikuform_workspace', $name, false );
		return $name;
	}

	/**
	 * A message for the next page load, for this user only.
	 *
	 * @param string $text The message.
	 * @param string $type success | error.
	 */
	private static function flash( $text, $type ) {
		set_transient(
			'haikuform_flash_' . get_current_user_id(),
			array(
				'text' => $text,
				'type' => $type,
			),
			60
		);
	}

	/**
	 * The page.
	 */
	public static function render() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$connected = Haikuform_Api::connected();
		$key       = Haikuform_Api::key();
		$workspace = (string) get_option( 'haikuform_workspace', '' );
		$defaults  = haikuform_defaults();
		$hosts     = haikuform_form_hosts();
		$fetched   = (int) get_option( 'haikuform_forms_fetched', 0 );
		$app       = haikuform_app_origin();
		$messages  = array(
			'saved'      => array( __( 'Key saved. Your forms are now listed in the block and the Elementor widget.', 'haikuform' ), 'success' ),
			'removed'    => array( __( 'Key removed. Blocks keep working; paste form links to add new ones.', 'haikuform' ), 'success' ),
			'cleared'    => array( __( 'Cache cleared. The forms list is fetched again next time.', 'haikuform' ), 'success' ),
			'bad_format' => array( __( 'That doesn\'t look like a Haikuform API key.', 'haikuform' ), 'error' ),
		);
		// A fixed message chosen by a code: nothing from the address is printed.
		$code  = isset( $_GET['haikuform_msg'] ) ? sanitize_key( wp_unslash( $_GET['haikuform_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$flash = get_transient( 'haikuform_flash_' . get_current_user_id() );
		delete_transient( 'haikuform_flash_' . get_current_user_id() );
		?>
		<div class="wrap haikuform-settings">
			<h1><?php esc_html_e( 'Haikuform', 'haikuform' ); ?></h1>

			<?php if ( isset( $messages[ $code ] ) ) : ?>
				<div class="notice notice-<?php echo esc_attr( $messages[ $code ][1] ); ?>"><p><?php echo esc_html( $messages[ $code ][0] ); ?></p></div>
			<?php endif; ?>
			<?php if ( is_array( $flash ) && isset( $flash['text'], $flash['type'] ) ) : ?>
				<div class="notice notice-<?php echo esc_attr( 'error' === $flash['type'] ? 'error' : 'success' ); ?>"><p><?php echo esc_html( $flash['text'] ); ?></p></div>
			<?php endif; ?>

			<?php if ( ! $connected && ! get_option( 'haikuform_notice_dismissed' ) ) : ?>
				<div class="notice notice-info">
					<p>
						<?php esc_html_e( 'Connect to pick forms from a list. Without a key, paste a form\'s link into the block or shortcode: that works too.', 'haikuform' ); ?>
					</p>
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
						<?php wp_nonce_field( 'haikuform_key' ); ?>
						<input type="hidden" name="action" value="haikuform_key" />
						<input type="hidden" name="haikuform_do" value="dismiss" />
						<p><button type="submit" class="button-link"><?php esc_html_e( 'Dismiss', 'haikuform' ); ?></button></p>
					</form>
				</div>
			<?php endif; ?>

			<?php if ( $connected ) : ?>
				<p>
					<?php
					if ( '' !== $workspace ) {
						printf(
							/* translators: %s: workspace name */
							esc_html__( 'Connected to %s. Pick forms from a list in the block and the Elementor widget.', 'haikuform' ),
							'<b>' . esc_html( $workspace ) . '</b>'
						);
					} else {
						esc_html_e( 'Connected. Pick forms from a list in the block and the Elementor widget.', 'haikuform' );
					}
					?>
				</p>
			<?php endif; ?>

			<h2><?php esc_html_e( 'Connection', 'haikuform' ); ?></h2>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<?php wp_nonce_field( 'haikuform_key' ); ?>
				<input type="hidden" name="action" value="haikuform_key" />
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><label for="haikuform_api_key"><?php esc_html_e( 'API key', 'haikuform' ); ?></label></th>
						<td>
							<?php if ( $connected ) : ?>
								<input type="text" id="haikuform_api_key" class="regular-text code" value="<?php echo esc_attr( self::masked( $key ) ); ?>" readonly />
								<button type="submit" name="haikuform_do" value="test" class="button"><?php esc_html_e( 'Test', 'haikuform' ); ?></button>
								<button type="submit" name="haikuform_do" value="remove" class="button button-link-delete"><?php esc_html_e( 'Remove key', 'haikuform' ); ?></button>
							<?php else : ?>
								<input type="password" id="haikuform_api_key" name="haikuform_api_key" class="regular-text code" autocomplete="off" spellcheck="false" />
								<button type="submit" name="haikuform_do" value="save" class="button button-primary"><?php esc_html_e( 'Save key', 'haikuform' ); ?></button>
							<?php endif; ?>
							<p class="description">
								<?php esc_html_e( 'Read forms only. Make one in Haikuform under Share → WordPress.', 'haikuform' ); ?>
							</p>
						</td>
					</tr>
					<?php if ( $connected ) : ?>
						<tr>
							<th scope="row"><?php esc_html_e( 'Forms list', 'haikuform' ); ?></th>
							<td>
								<p>
									<?php
									esc_html_e( 'Cached for 5 minutes.', 'haikuform' );
									if ( $fetched > 0 ) {
										echo ' ';
										printf(
											/* translators: %s: a time span, such as "2 mins" */
											esc_html__( 'Last fetched %s ago.', 'haikuform' ),
											esc_html( human_time_diff( $fetched ) )
										);
									}
									?>
								</p>
								<button type="submit" name="haikuform_do" value="clear" class="button"><?php esc_html_e( 'Clear cache', 'haikuform' ); ?></button>
							</td>
						</tr>
					<?php endif; ?>
				</table>
			</form>

			<form method="post" action="options.php">
				<?php settings_fields( 'haikuform' ); ?>
				<h2><?php esc_html_e( 'Defaults for new blocks', 'haikuform' ); ?></h2>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><label for="haikuform_default_type"><?php esc_html_e( 'Embed type', 'haikuform' ); ?></label></th>
						<td>
							<select id="haikuform_default_type" name="haikuform_defaults[type]">
								<?php foreach ( haikuform_embed_type_labels() as $value => $label ) : ?>
									<option value="<?php echo esc_attr( $value ); ?>" <?php selected( $defaults['type'], $value ); ?>><?php echo esc_html( $label ); ?></option>
								<?php endforeach; ?>
							</select>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="haikuform_default_button"><?php esc_html_e( 'Button text', 'haikuform' ); ?></label></th>
						<td>
							<input type="text" id="haikuform_default_button" name="haikuform_defaults[button_text]" class="regular-text" maxlength="40" value="<?php echo esc_attr( $defaults['button_text'] ); ?>" placeholder="<?php esc_attr_e( 'Open form', 'haikuform' ); ?>" />
							<p class="description"><?php esc_html_e( 'For popup, slide-in, side tab and button embeds.', 'haikuform' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Page details', 'haikuform' ); ?></th>
						<td>
							<fieldset>
								<label><input type="checkbox" name="haikuform_defaults[page_details]" value="1" <?php checked( $defaults['page_details'] ); ?> /> <?php esc_html_e( 'Send page URL, page title and UTM values to matching hidden fields', 'haikuform' ); ?></label><br />
								<label><input type="checkbox" name="haikuform_defaults[user_details]" value="1" <?php checked( $defaults['user_details'] ); ?> /> <?php esc_html_e( 'Also send the logged-in visitor\'s name and email (personal data)', 'haikuform' ); ?></label>
								<p class="description"><?php esc_html_e( 'Values go to the form\'s hidden fields of the same name: page_url, page_title, utm_source, utm_medium, utm_campaign, utm_term, utm_content, name and email. Add them to the form in Haikuform.', 'haikuform' ); ?></p>
							</fieldset>
						</td>
					</tr>
				</table>

				<h2><?php esc_html_e( 'Form domains', 'haikuform' ); ?></h2>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><label for="haikuform_form_hosts"><?php esc_html_e( 'Custom domains', 'haikuform' ); ?></label></th>
						<td>
							<textarea id="haikuform_form_hosts" name="haikuform_form_hosts" rows="3" class="large-text code" placeholder="forms.example.com"><?php echo esc_textarea( implode( "\n", $hosts ) ); ?></textarea>
							<p class="description">
								<?php esc_html_e( 'If your forms use your own domain, add it here, one per line, so pasted links on it work. Forms then load from that domain alone. Connecting adds your domains for you.', 'haikuform' ); ?>
							</p>
						</td>
					</tr>
				</table>

				<?php Haikuform_Site_Popup::fields(); ?>
				<?php submit_button( __( 'Save changes', 'haikuform' ) ); ?>
			</form>

			<h2><?php esc_html_e( 'What this plugin sends', 'haikuform' ); ?></h2>
			<p style="max-width:720px">
				<?php esc_html_e( 'Only after you save a key does this site call Haikuform, to list your forms (the key goes with each request). Visitors\' browsers load each form, and its script, from the form\'s own address. Nothing else is sent, and the plugin doesn\'t track anyone.', 'haikuform' ); ?>
			</p>
			<p>
				<a href="<?php echo esc_url( $app . '/legal/terms' ); ?>" target="_blank" rel="noopener"><?php esc_html_e( 'Haikuform terms', 'haikuform' ); ?></a>
				&middot;
				<a href="<?php echo esc_url( $app . '/legal/privacy' ); ?>" target="_blank" rel="noopener"><?php esc_html_e( 'Privacy', 'haikuform' ); ?></a>
			</p>
		</div>
		<?php
	}

	/**
	 * A key with all but its start and last four hidden.
	 *
	 * @param string $key The key.
	 * @return string
	 */
	public static function masked( $key ) {
		$prefix = preg_match( '/^[a-z]{2,8}_live_/', $key, $m ) ? $m[0] : '';
		return $prefix . str_repeat( '•', 16 ) . substr( $key, -4 );
	}
}
