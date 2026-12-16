<?php
/**
 * Settings → Haikuform → "Show a form when visitors leave": one exit
 * popup on every matching page, without adding a block to each.
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

/**
 * The site-wide exit popup.
 */
class Haikuform_Site_Popup {

	/** The option's name. */
	const OPTION = 'haikuform_exit';

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		// Early in the footer, so its script is printed with the others.
		add_action( 'wp_footer', array( __CLASS__, 'print_popup' ), 5 );
	}

	/**
	 * Saved with the rest of the settings page.
	 */
	public static function register() {
		register_setting(
			'haikuform',
			self::OPTION,
			array(
				'type'              => 'object',
				'sanitize_callback' => array( __CLASS__, 'sanitize' ),
				'show_in_rest'      => false,
				'default'           => array(),
			)
		);
	}

	/**
	 * The saved settings, with defaults.
	 *
	 * @return array{enabled:bool,form:string,type:string,cap:string,where:string,post_types:string[],categories:int[],pages:int[],not_categories:int[],not_pages:int[]}
	 */
	public static function settings() {
		$saved = get_option( self::OPTION, array() );
		$saved = is_array( $saved ) ? $saved : array();
		return array_merge(
			array(
				'enabled'        => false,
				'form'           => '',
				'type'           => 'popup',
				'cap'            => '',
				'where'          => 'all',
				'post_types'     => array(),
				'categories'     => array(),
				'pages'          => array(),
				'not_categories' => array(),
				'not_pages'      => array(),
			),
			$saved
		);
	}

	/**
	 * Cleans the submitted settings.
	 *
	 * @param mixed $input The submitted values.
	 * @return array
	 */
	public static function sanitize( $input ) {
		$input = is_array( $input ) ? $input : array();
		$form  = isset( $input['form'] ) ? trim( sanitize_text_field( (string) $input['form'] ) ) : '';
		if ( '' !== $form && is_wp_error( haikuform_parse_form( $form ) ) ) {
			add_settings_error( self::OPTION, 'haikuform_exit_form', haikuform_parse_form( $form )->get_error_message() );
			$form = '';
		}
		$type = isset( $input['type'] ) ? sanitize_key( $input['type'] ) : 'popup';
		$cap  = isset( $input['cap'] ) ? sanitize_text_field( (string) $input['cap'] ) : '';
		$ids  = function ( $key ) use ( $input ) {
			return isset( $input[ $key ] ) && is_array( $input[ $key ] )
				? array_values( array_unique( array_filter( array_map( 'absint', $input[ $key ] ) ) ) )
				: array();
		};
		$types = array_keys( get_post_types( array( 'public' => true ) ) );
		return array(
			'enabled'        => ! empty( $input['enabled'] ) && '' !== $form,
			'form'           => $form,
			'type'           => in_array( $type, array( 'popup', 'slider', 'full_page' ), true ) ? $type : 'popup',
			'cap'            => isset( haikuform_exit_cap_labels()[ $cap ] ) ? $cap : '',
			'where'          => isset( $input['where'] ) && 'some' === $input['where'] ? 'some' : 'all',
			'post_types'     => isset( $input['post_types'] ) && is_array( $input['post_types'] )
				? array_values( array_intersect( array_map( 'sanitize_key', $input['post_types'] ), $types ) )
				: array(),
			'categories'     => $ids( 'categories' ),
			'pages'          => $ids( 'pages' ),
			'not_categories' => $ids( 'not_categories' ),
			'not_pages'      => $ids( 'not_pages' ),
		);
	}

	/**
	 * Whether the popup belongs on the page being shown. A "Don't show"
	 * choice always wins.
	 *
	 * @param array $o The settings.
	 * @return bool
	 */
	public static function applies( $o ) {
		if ( is_admin() || is_feed() || is_embed() || is_preview() ) {
			return false;
		}
		$id = is_singular() ? (int) get_queried_object_id() : 0;
		if ( $id && in_array( $id, $o['not_pages'], true ) ) {
			return false;
		}
		if ( $o['not_categories'] && self::in_categories( $o['not_categories'], $id ) ) {
			return false;
		}
		if ( 'some' !== $o['where'] ) {
			return true;
		}
		if ( $id && in_array( $id, $o['pages'], true ) ) {
			return true;
		}
		if ( $o['post_types'] && is_singular( $o['post_types'] ) ) {
			return true;
		}
		return $o['categories'] && self::in_categories( $o['categories'], $id );
	}

	/**
	 * A post in one of the categories, or one of the categories' archives.
	 *
	 * @param int[] $categories Category ids.
	 * @param int   $id         The post being shown, or 0.
	 * @return bool
	 */
	private static function in_categories( $categories, $id ) {
		return ( $id && is_singular( 'post' ) && has_category( $categories, $id ) ) || is_category( $categories );
	}

	/**
	 * Prints the popup on matching pages.
	 */
	public static function print_popup() {
		$o = self::settings();
		if ( empty( $o['enabled'] ) || '' === $o['form'] || ! self::applies( $o ) ) {
			return;
		}
		echo haikuform_render_embed( // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built from escaped parts.
			array(
				'form'      => $o['form'],
				'type'      => $o['type'],
				'trigger'   => 'exit',
				'cap'       => $o['cap'],
				'no_button' => true,
			)
		);
	}

	/**
	 * The section on the settings page, inside its form.
	 */
	public static function fields() {
		$o          = self::settings();
		$forms      = Haikuform_Api::connected() ? Haikuform_Api::forms() : array();
		$forms      = is_wp_error( $forms ) ? array() : $forms;
		$pages      = get_pages( array( 'number' => 300 ) );
		$categories = get_categories( array( 'hide_empty' => false, 'number' => 300 ) );
		$types      = get_post_types( array( 'public' => true ), 'objects' );
		$name       = self::OPTION;
		$ids        = function ( $list ) {
			return array_map( 'intval', (array) $list );
		};
		?>
		<h2><?php esc_html_e( 'Show a form when visitors leave', 'haikuform' ); ?></h2>
		<p class="description" style="max-width:720px">
			<?php esc_html_e( 'One popup on the pages you choose, opened as a visitor is about to leave: when the pointer leaves through the top on a computer, or after a quick scroll back up on a phone. The wait, how it behaves on phones and consent are set on the form in Haikuform, under Share → Embed. Exit intent needs Haikuform\'s Starter plan or above.', 'haikuform' ); ?>
		</p>
		<table class="form-table" role="presentation">
			<tr>
				<th scope="row"><?php esc_html_e( 'Exit popup', 'haikuform' ); ?></th>
				<td>
					<label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[enabled]" value="1" <?php checked( $o['enabled'] ); ?> /> <?php esc_html_e( 'Show a form when visitors leave', 'haikuform' ); ?></label>
				</td>
			</tr>
			<tr>
				<th scope="row"><label for="haikuform_exit_form"><?php esc_html_e( 'Form', 'haikuform' ); ?></label></th>
				<td>
					<?php if ( $forms ) : ?>
						<select id="haikuform_exit_form" name="<?php echo esc_attr( $name ); ?>[form]">
							<option value=""><?php esc_html_e( 'Choose a form', 'haikuform' ); ?></option>
							<?php foreach ( $forms as $form ) : ?>
								<option value="<?php echo esc_attr( $form['url'] ); ?>" <?php selected( $o['form'], $form['url'] ); ?>><?php echo esc_html( $form['name'] ); ?></option>
							<?php endforeach; ?>
						</select>
					<?php else : ?>
						<input type="text" id="haikuform_exit_form" name="<?php echo esc_attr( $name ); ?>[form]" class="regular-text code" value="<?php echo esc_attr( $o['form'] ); ?>" placeholder="https://…/f/your-form" />
						<p class="description"><?php esc_html_e( 'The form\'s link or id. Connect a key above to pick from a list.', 'haikuform' ); ?></p>
					<?php endif; ?>
				</td>
			</tr>
			<tr>
				<th scope="row"><label for="haikuform_exit_type"><?php esc_html_e( 'Opens as', 'haikuform' ); ?></label></th>
				<td>
					<select id="haikuform_exit_type" name="<?php echo esc_attr( $name ); ?>[type]">
						<?php
						foreach ( array(
							'popup'     => __( 'Popup', 'haikuform' ),
							'slider'    => __( 'Slide-in', 'haikuform' ),
							'full_page' => __( 'Full page', 'haikuform' ),
						) as $value => $label ) :
							?>
							<option value="<?php echo esc_attr( $value ); ?>" <?php selected( $o['type'], $value ); ?>><?php echo esc_html( $label ); ?></option>
						<?php endforeach; ?>
					</select>
				</td>
			</tr>
			<tr>
				<th scope="row"><label for="haikuform_exit_cap"><?php esc_html_e( 'How often', 'haikuform' ); ?></label></th>
				<td>
					<select id="haikuform_exit_cap" name="<?php echo esc_attr( $name ); ?>[cap]">
						<?php foreach ( haikuform_exit_cap_labels() as $value => $label ) : ?>
							<option value="<?php echo esc_attr( $value ); ?>" <?php selected( $o['cap'], $value ); ?>><?php echo esc_html( $label ); ?></option>
						<?php endforeach; ?>
					</select>
				</td>
			</tr>
			<tr>
				<th scope="row"><?php esc_html_e( 'Show on', 'haikuform' ); ?></th>
				<td>
					<fieldset>
						<label><input type="radio" name="<?php echo esc_attr( $name ); ?>[where]" value="all" <?php checked( $o['where'], 'all' ); ?> /> <?php esc_html_e( 'Every page', 'haikuform' ); ?></label><br />
						<label><input type="radio" name="<?php echo esc_attr( $name ); ?>[where]" value="some" <?php checked( $o['where'], 'some' ); ?> /> <?php esc_html_e( 'Only these:', 'haikuform' ); ?></label>
						<p><b><?php esc_html_e( 'Post types', 'haikuform' ); ?></b><br />
							<?php foreach ( $types as $type ) : ?>
								<label style="margin-right:12px"><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[post_types][]" value="<?php echo esc_attr( $type->name ); ?>" <?php checked( in_array( $type->name, (array) $o['post_types'], true ) ); ?> /> <?php echo esc_html( $type->labels->name ); ?></label>
							<?php endforeach; ?>
						</p>
						<?php self::id_checkboxes( __( 'Posts in these categories', 'haikuform' ), $name . '[categories][]', $categories, $ids( $o['categories'] ) ); ?>
						<?php self::page_select( __( 'These pages', 'haikuform' ), 'haikuform_exit_pages', $name . '[pages][]', $pages, $ids( $o['pages'] ) ); ?>
					</fieldset>
				</td>
			</tr>
			<tr>
				<th scope="row"><?php esc_html_e( 'Don\'t show on', 'haikuform' ); ?></th>
				<td>
					<fieldset>
						<?php self::id_checkboxes( __( 'Posts in these categories', 'haikuform' ), $name . '[not_categories][]', $categories, $ids( $o['not_categories'] ) ); ?>
						<?php self::page_select( __( 'These pages', 'haikuform' ), 'haikuform_exit_not_pages', $name . '[not_pages][]', $pages, $ids( $o['not_pages'] ) ); ?>
						<p class="description"><?php esc_html_e( 'A "Don\'t show" choice always wins.', 'haikuform' ); ?></p>
					</fieldset>
				</td>
			</tr>
		</table>
		<?php
	}

	/**
	 * Checkboxes for categories.
	 *
	 * @param string    $title    The list's title.
	 * @param string    $field    The field's name.
	 * @param WP_Term[] $terms    The categories.
	 * @param int[]     $selected Chosen ids.
	 */
	private static function id_checkboxes( $title, $field, $terms, $selected ) {
		if ( ! $terms ) {
			return;
		}
		echo '<p><b>' . esc_html( $title ) . '</b><br />';
		foreach ( $terms as $term ) {
			printf(
				'<label style="margin-right:12px"><input type="checkbox" name="%1$s" value="%2$d" %3$s /> %4$s</label>',
				esc_attr( $field ),
				(int) $term->term_id,
				checked( in_array( (int) $term->term_id, $selected, true ), true, false ),
				esc_html( $term->name )
			);
		}
		echo '</p>';
	}

	/**
	 * A multiple choice of pages.
	 *
	 * @param string    $title    The list's title.
	 * @param string    $id       The element's id.
	 * @param string    $field    The field's name.
	 * @param WP_Post[] $pages    The pages.
	 * @param int[]     $selected Chosen ids.
	 */
	private static function page_select( $title, $id, $field, $pages, $selected ) {
		if ( ! $pages ) {
			return;
		}
		printf( '<p><label for="%1$s"><b>%2$s</b></label><br />', esc_attr( $id ), esc_html( $title ) );
		printf( '<select id="%1$s" name="%2$s" multiple size="6" style="min-width:320px">', esc_attr( $id ), esc_attr( $field ) );
		foreach ( $pages as $page ) {
			printf(
				'<option value="%1$d" %2$s>%3$s</option>',
				(int) $page->ID,
				selected( in_array( (int) $page->ID, $selected, true ), true, false ),
				esc_html( get_the_title( $page ) ? get_the_title( $page ) : __( '(no title)', 'haikuform' ) )
			);
		}
		echo '</select><br /><span class="description">' . esc_html__( 'Hold Ctrl or ⌘ to choose more than one.', 'haikuform' ) . '</span></p>';
	}
}
