import { Component, input } from '@angular/core'

import type { Page } from '../page.ts'

@Component({
  selector: 'expim-show-more',
  templateUrl: './show-more.component.html',
})
export class ShowMoreComponent {
  readonly total = input.required<number>()
  readonly page = input.required<Page>()
}
