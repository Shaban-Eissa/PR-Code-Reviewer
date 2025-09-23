import { DatePipe } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, DatePipe],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  COUnter = 0;

  onClick() {
    this.COUnter++;
    console.log('Counter:', this.COUnter); // ⚠️ not production-ready logging
  }
}
