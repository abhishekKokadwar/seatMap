import { afterEach, expect, it } from 'vitest'
import { recent, remember } from './recent'

afterEach(() => sessionStorage.clear())

it('resumes the last step without repeating an event, limited to three', () => {
  for (const id of ['a', 'b', 'c', 'd']) remember(id, 'hall')
  remember('b', 'rules')
  expect(recent()).toEqual([{ id: 'b', step: 'rules' }, { id: 'd', step: 'hall' }, { id: 'c', step: 'hall' }])
})

it('ignores unreadable history and unexpected steps', () => {
  sessionStorage.setItem('seatmap.recent', 'bad data')
  expect(recent()).toEqual([])
  remember('event', 'invalid')
  expect(recent()).toEqual([])
})
